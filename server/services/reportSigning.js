import ReportCard from "../models/ReportCard.js";
import Signature from "../models/Signature.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { imageInfo } from "../utils/imageInfo.js";
import { ROLES } from "../utils/roles.js";
import { cardFingerprint, newVerifyCode } from "../utils/reportFingerprint.js";
import { isClassTeacherOf } from "../utils/studentAccess.js";
import { computeReportCard } from "./reportCardService.js";

/** People who may keep a signature on file. */
export const SIGNERS = [ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const PRINCIPALS = [ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const TITLES = { classTeacher: "Class teacher", principal: "Principal" };
const MAX_BYTES = 200 * 1024;

const sid = (x) => String(x?._id ?? x);
const person = (u) => `${u.firstName} ${u.lastName}`;

/** Store a drawn or uploaded signature (a PNG data URL). Only real PNGs of a sensible size are accepted. */
export async function saveSignature(user, dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? "");
  if (!m) throw ApiError.badRequest("Use a PNG image of your signature.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length > MAX_BYTES) throw ApiError.badRequest("That signature image is too large. Keep it under 200 KB.");
  const info = imageInfo(buf);
  if (!info || info.mime !== "image/png") throw ApiError.badRequest("That doesn't look like a PNG image.");
  if (info.width < 60 || info.height < 20 || info.width > 1200 || info.height > 600) throw ApiError.badRequest("The signature should be between 60×20 and 1200×600 pixels.");
  await Signature.findOneAndUpdate({ user: user._id }, { $set: { image: buf, width: info.width, height: info.height } }, { upsert: true, new: true });
}

/** What the viewer may sign as, for this student. */
export async function signableAs(user, student) {
  const out = [];
  if (await isClassTeacherOf(user, student.class)) out.push("classTeacher");
  if (PRINCIPALS.includes(user.role)) out.push("principal");
  return out;
}

/** The signatures on a card as they stand now: valid only if the card still reads exactly as when signed. */
export function signatureStatus(doc, hash) {
  return ["classTeacher", "principal"].flatMap((as) => {
    const s = doc?.signatures?.[as];
    return s ? [{ as, title: s.title, name: s.name, at: s.at, valid: s.contentHash === hash, user: sid(s.user) }] : [];
  });
}

async function loadFor(student, year, term, settings) {
  const [card, doc] = await Promise.all([computeReportCard({ student, year, term, settings }), ReportCard.findOne({ student: student._id, academicYearId: year._id, termId: term._id })]);
  return { card, doc };
}

/** Sign one card. Throws a readable message if the signer may not, has no signature on file, or there is nothing to sign. */
export async function signCard({ user, student, year, term, settings, as }) {
  if (!TITLES[as]) throw ApiError.badRequest("Choose how you are signing.");
  if (!(await signableAs(user, student)).includes(as)) throw ApiError.forbidden(as === "principal" ? "Only the principal signs as principal." : "Only the class teacher signs as class teacher.");
  if (!(await Signature.exists({ user: user._id }))) throw ApiError.badRequest("Add your signature first (My profile → My signature).");
  const { card, doc } = await loadFor(student, year, term, settings);
  if (!card.subjects.some((s) => s.average !== null && s.average !== undefined)) throw ApiError.badRequest("There are no approved results to sign yet.");
  const hash = cardFingerprint({ studentId: student._id, yearId: year._id, termId: term._id, card, doc });
  return ReportCard.findOneAndUpdate(
    { student: student._id, academicYearId: year._id, termId: term._id },
    {
      $set: { academicYearLabel: year.label, termLabel: term.name, [`signatures.${as}`]: { user: user._id, name: person(user), title: TITLES[as], at: new Date(), contentHash: hash } },
      $setOnInsert: {},
    },
    { new: true, upsert: true }
  ).then(async (rc) => {
    if (!rc.verifyCode) {
      for (let i = 0; i < 5 && !rc.verifyCode; i++) {
        try { rc = await ReportCard.findOneAndUpdate({ _id: rc._id, verifyCode: { $exists: false } }, { $set: { verifyCode: newVerifyCode() } }, { new: true }) ?? (await ReportCard.findById(rc._id)); } catch (e) { if (e?.code !== 11000) throw e; }
      }
    }
    return rc;
  });
}

/** Take back your own signature from a card. */
export async function withdrawSignature({ user, student, year, term, as }) {
  const rc = await ReportCard.findOne({ student: student._id, academicYearId: year._id, termId: term._id });
  const s = rc?.signatures?.[as];
  if (!s) return;
  if (sid(s.user) !== sid(user)) throw ApiError.forbidden("You can only take back your own signature.");
  await ReportCard.updateOne({ _id: rc._id }, { $unset: { [`signatures.${as}`]: "" } });
}

/** Sign every card in a class that has approved results. Returns what was signed and what was skipped. */
export async function signClass({ user, classId, year, term, settings, as }) {
  const students = await Student.find({ class: classId, status: "active" }).populate("user", "firstName lastName");
  let signed = 0; const skipped = [];
  for (const s of students) {
    try { await signCard({ user, student: s, year, term, settings, as }); signed++; }
    catch (err) {
      if (err.statusCode === 403 || /Add your signature/.test(err.message)) throw err; // not allowed at all: stop, don't skip quietly
      skipped.push({ student: person(s.user), reason: err.message });
    }
  }
  return { signed, skipped };
}
