import ReportCard from "../models/ReportCard.js";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { cardFingerprint } from "../utils/reportFingerprint.js";
import { computeReportCard } from "../services/reportCardService.js";
import { signatureStatus } from "../services/reportSigning.js";

const initials = (u) => `${u.firstName?.[0] ?? ""}. ${u.lastName?.[0] ?? ""}.`.toUpperCase();

// GET /api/verify/:code   (public: someone holding a printed report card checks it is genuine and unchanged)
export const verify = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase().trim();
  const doc = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(code) ? await ReportCard.findOne({ verifyCode: code }) : null;
  if (!doc) throw ApiError.notFound("We couldn't find a document with that code.");
  const [student, settings] = await Promise.all([Student.findById(doc.student).populate("user", "firstName lastName"), SchoolSettings.getSettings()]);
  const year = settings.academicYears.id(doc.academicYearId);
  const term = year?.terms.id(doc.termId);
  if (!student || !year || !term) throw ApiError.notFound("We couldn't find a document with that code.");
  const card = await computeReportCard({ student, year, term, settings });
  const hash = cardFingerprint({ studentId: student._id, yearId: year._id, termId: term._id, card, doc });
  const sigs = signatureStatus(doc, hash);
  // Only the school's name and the student's initials are shown: enough to match a document in hand, not to identify a child to a stranger.
  res.json({
    success: true,
    data: {
      school: settings.schoolName, document: "Report card", term: term.name, year: year.label, student: initials(student.user), published: doc.published,
      signatures: sigs.map((s) => ({ title: s.title, name: s.name, at: s.at, valid: s.valid })),
      valid: sigs.length > 0 && sigs.every((s) => s.valid) && doc.published,
    },
  });
});
