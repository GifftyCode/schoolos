import { emit } from "../utils/domainEvents.js";
import ReportCard from "../models/ReportCard.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent, isClassTeacherOf } from "../utils/studentAccess.js";
import { computeReportCard } from "../services/reportCardService.js";
import Signature from "../models/Signature.js";
import Class from "../models/Class.js";
import { cardFingerprint } from "../utils/reportFingerprint.js";
import { signCard, signableAs, signatureStatus, signClass, withdrawSignature } from "../services/reportSigning.js";
import { renderReportCard, renderTranscript } from "../services/pdfReports.js";
import { ROLES } from "../utils/roles.js";
import { REGION } from "../config/region.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

// Report cards are a whole-class-teacher artifact, same reasoning as the
// daily attendance register (Feature 4's patch) — the class/form teacher
// owns it, not every subject teacher. Controls both preview-before-publish
// access and who can edit comments/publish.
async function canManageReportCard(user, student) {
  if (LEADERSHIP_ROLES.includes(user.role)) return true;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    return isClassTeacherOf(user, student.class);
  }
  return false;
}

// GET /api/report-cards/:studentId?academicYearId=&termId=
export const getReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);

  const { academicYearId, termId } = req.query;
  if (!academicYearId || !termId) throw ApiError.badRequest("academicYearId and termId are required");

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const canManage = await canManageReportCard(req.user, student);
  const reportCardDoc = await ReportCard.findOne({ student: student._id, academicYearId, termId });
  const published = reportCardDoc?.published || false;

  const base = {
    student: {
      id: student._id, name: `${student.user.firstName} ${student.user.lastName}`,
      studentId: student.studentId, yearGroup: student.yearGroup,
    },
    academicYearLabel: year.label,
    termLabel: term.name,
    published,
    canEdit: canManage,
  };

  // Not published, and this viewer isn't allowed a preview (parent/student
  // before the class teacher publishes) — return the shell only.
  if (!published && !canManage) {
    return res.json({ success: true, data: base });
  }

  const card = await computeReportCard({ student, year, term, settings });

  res.json({
    success: true,
    data: {
      ...base,
      subjects: card.subjects,
      overallAverage: card.overallAverage,
      overallGrade: card.overallGrade,
      position: card.position,
      classSize: card.classSize,
      attendance: card.attendance,
      // Staff only: results still awaiting moderation, so a card isn't mistaken for final.
      pendingAssessments: canManage ? card.pendingAssessments : undefined,
      classTeacherComment: reportCardDoc?.classTeacherComment || "",
      principalComment: reportCardDoc?.principalComment || "",
      conduct: reportCardDoc?.conduct || "",
      signatures: signatureStatus(reportCardDoc, cardFingerprint({ studentId: student._id, yearId: year._id, termId: term._id, card, doc: reportCardDoc })).map(({ user, ...s }) => ({ ...s, mine: String(user) === String(req.user._id) })),
      signAs: canManage ? await signableAs(req.user, student) : [],
      verifyCode: canManage ? reportCardDoc?.verifyCode || null : undefined,
    },
  });
});

// PATCH /api/report-cards/:studentId — class teacher or leadership only
export const updateReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  if (!(await canManageReportCard(req.user, student))) {
    throw ApiError.forbidden("You do not manage this student's report card");
  }

  const { academicYearId, termId, classTeacherComment, principalComment, conduct } = req.body;
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const update = { academicYearLabel: year.label, termLabel: term.name };
  if (classTeacherComment !== undefined) update.classTeacherComment = classTeacherComment;
  if (principalComment !== undefined) update.principalComment = principalComment;
  if (conduct !== undefined) update.conduct = conduct;

  const reportCard = await ReportCard.findOneAndUpdate(
    { student: student._id, academicYearId, termId },
    { $set: update },
    { new: true, upsert: true }
  );

  res.json({ success: true, message: "Report card updated", data: { reportCard } });
});

// PATCH /api/report-cards/:studentId/publish
export const publishReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  if (!(await canManageReportCard(req.user, student))) {
    throw ApiError.forbidden("You do not manage this student's report card");
  }

  const { academicYearId, termId, published } = req.body;
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const reportCard = await ReportCard.findOneAndUpdate(
    { student: student._id, academicYearId, termId },
    {
      $set: {
        academicYearLabel: year.label, termLabel: term.name,
        published, publishedAt: published ? new Date() : null,
        publishedBy: published ? req.user._id : null,
      },
    },
    { new: true, upsert: true }
  );

  if (published) await emit("reportcard.published", { studentId: student._id, termLabel: term.name, yearLabel: year.label });
  res.json({
    success: true,
    message: published ? "Report card published" : "Report card unpublished",
    data: { reportCard },
  });
});

// ───────────────────────────── PDF downloads ─────────────────────────────

const schoolInfo = (settings) => ({
  name: settings.schoolName, address: settings.address, phone: settings.phone, email: settings.email,
});
const safe = (s) => String(s).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

function sendPdf(res, buffer, filename) {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}.pdf"`,
    "Content-Length": buffer.length,
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
}

async function loadStudentForPdf(req) {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("class", "name")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  return student;
}

const studentInfo = (student) => ({
  name: `${student.user.firstName} ${student.user.lastName}`,
  studentId: student.studentId,
  className: student.class?.name,
  yearGroup: student.yearGroup,
});

// GET /api/report-cards/:studentId/pdf?academicYearId=&termId=
export const downloadReportCardPdf = asyncHandler(async (req, res) => {
  const student = await loadStudentForPdf(req);
  const { academicYearId, termId } = req.query;
  if (!academicYearId || !termId) throw ApiError.badRequest("academicYearId and termId are required");

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  const term = year?.terms.id(termId);
  if (!year || !term) throw ApiError.badRequest("Term not found");

  const canManage = await canManageReportCard(req.user, student);
  const doc = await ReportCard.findOne({ student: student._id, academicYearId, termId });
  const published = doc?.published || false;
  if (!published && !canManage) throw ApiError.forbidden("This report card hasn't been published yet");

  const card = await computeReportCard({ student, year, term, settings });
  // Signatures only count while the card still reads as it did when they were made.
  const status = signatureStatus(doc, cardFingerprint({ studentId: student._id, yearId: year._id, termId: term._id, card, doc })).filter((s) => s.valid);
  const images = await Signature.find({ user: { $in: status.map((s) => s.user) } }).select("+image");
  const imageOf = new Map(images.map((i) => [String(i.user), i.image]));
  const pdf = await renderReportCard({
    school: schoolInfo(settings),
    student: studentInfo(student),
    yearLabel: year.label, termLabel: term.name,
    card, published, bands: settings.gradingBands,
    comments: { classTeacher: doc?.classTeacherComment, principal: doc?.principalComment },
    conduct: doc?.conduct,
    signed: status.map((s) => ({ as: s.as, name: s.name, title: s.title, at: s.at, image: imageOf.get(s.user) ?? null })),
    verifyCode: status.length ? doc.verifyCode : undefined,
    lang: req.user.language,
  });
  sendPdf(res, pdf, `Report-card_${safe(student.studentId)}_${safe(term.name)}_${safe(year.label)}`);
});

// GET /api/report-cards/:studentId/transcript — every PUBLISHED term, oldest first
export const downloadTranscriptPdf = asyncHandler(async (req, res) => {
  const student = await loadStudentForPdf(req);
  const settings = await SchoolSettings.getSettings();
  const docs = await ReportCard.find({ student: student._id, published: true });

  const terms = [];
  for (const d of docs) {
    const year = settings.academicYears.id(d.academicYearId);
    const term = year?.terms.id(d.termId);
    if (!year || !term) continue;
    terms.push({ year, term, card: await computeReportCard({ student, year, term, settings }) });
  }
  terms.sort((a, b) => new Date(a.term.startDate) - new Date(b.term.startDate));

  const pdf = await renderTranscript({
    school: schoolInfo(settings),
    student: {
      ...studentInfo(student),
      admissionDate: student.admissionDate ? new Date(student.admissionDate).toLocaleDateString(REGION.locale, { day: "numeric", month: "long", year: "numeric" }) : undefined,
    },
    terms: terms.map((t) => ({ yearLabel: t.year.label, termLabel: t.term.name, card: t.card })),
    bands: settings.gradingBands,
    lang: req.user.language,
  });
  sendPdf(res, pdf, `Transcript_${safe(student.studentId)}`);
});

// ───────────────────────────── Signing ─────────────────────────────

async function termOf(body) {
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(body.academicYearId);
  const term = year?.terms.id(body.termId);
  if (!year || !term) throw ApiError.badRequest("Term not found");
  return { settings, year, term };
}

// POST /api/report-cards/:studentId/sign   { academicYearId, termId, as: "classTeacher" | "principal" }
export const signReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  const { settings, year, term } = await termOf(req.body);
  await signCard({ user: req.user, student, year, term, settings, as: req.body.as });
  res.json({ success: true, message: "Report card signed" });
});

// DELETE /api/report-cards/:studentId/sign   { academicYearId, termId, as }
export const unsignReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  const { year, term } = await termOf(req.body);
  await withdrawSignature({ user: req.user, student, year, term, as: req.body.as });
  res.json({ success: true, message: "Signature withdrawn" });
});

// POST /api/report-cards/sign-class   { classId, academicYearId, termId, as }
export const signWholeClass = asyncHandler(async (req, res) => {
  const klass = await Class.findById(req.body.classId);
  if (!klass) throw ApiError.notFound("Class not found");
  const { settings, year, term } = await termOf(req.body);
  const result = await signClass({ user: req.user, classId: klass._id, year, term, settings, as: req.body.as });
  res.json({ success: true, message: `Signed ${result.signed} report card${result.signed === 1 ? "" : "s"}`, data: result });
});
