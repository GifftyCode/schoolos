import mongoose from "mongoose";
import Scholarship from "../models/Scholarship.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { schoolToday } from "../utils/schoolDate.js";
import { tt } from "../utils/messages.js";
import { guardianUserIds } from "../services/recipients.js";
import { notifySafe } from "../services/notifications.js";
import { applyToExisting } from "../services/scholarships.js";

const sid = (x) => String(x?._id ?? x);
const bad = (id) => !mongoose.isValidObjectId(id);
const nameOf = (s) => (s?.user ? `${s.user.firstName} ${s.user.lastName}` : "");
const totalApplied = (s) => Math.round(s.applied.reduce((n, a) => n + a.amount, 0) * 100) / 100;
const describe = (s) => (s.kind === "percent" ? `${s.value}%` : String(s.value));

const view = (s, student, { staff = true } = {}) => ({
  _id: s._id, name: s.name, category: s.category, kind: s.kind, value: s.value, covers: s.covers, capPerInvoice: s.capPerInvoice, status: s.status,
  academicYearId: s.academicYearId, academicYearLabel: s.academicYearLabel, termIds: s.termIds, conditions: s.conditions || "", reviewDate: s.reviewDate,
  totalApplied: totalApplied(s), invoices: s.applied.length,
  student: student ? { id: sid(student), name: nameOf(student), studentId: student.studentId, className: student.class?.name ?? "" } : undefined,
  ...(staff ? { sponsor: s.sponsor || "", notes: s.notes || "", createdAt: s.createdAt } : {}),
});

async function load(id) {
  const s = bad(id) ? null : await Scholarship.findById(id);
  if (!s) throw ApiError.notFound("Scholarship not found");
  return s;
}
const withStudent = (q) => q.populate({ path: "student", select: "studentId user class", populate: [{ path: "user", select: "firstName lastName" }, { path: "class", select: "name" }] });

// POST /api/scholarships
export const create = asyncHandler(async (req, res) => {
  const b = req.body;
  if (bad(b.studentId)) throw ApiError.notFound("Student not found");
  const student = await Student.findOne({ _id: b.studentId, status: "active" }).populate("user", "firstName lastName");
  if (!student) throw ApiError.notFound("Student not found");
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(b.academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  if (b.termIds.some((t) => !year.terms.id(t))) throw ApiError.badRequest("One of those terms isn't in that academic year");
  const s = await Scholarship.create({
    student: student._id, name: b.name, category: b.category, sponsor: b.sponsor, kind: b.kind, value: b.value, covers: [...new Set(b.covers)], capPerInvoice: b.capPerInvoice ?? null,
    academicYearId: year._id, academicYearLabel: year.label, termIds: b.termIds, conditions: b.conditions, reviewDate: b.reviewDate ?? null, notes: b.notes, approvedBy: req.user._id,
  });
  const applied = b.applyNow ? await applyToExisting(s, req.user) : [];
  await notifySafe({
    users: await guardianUserIds([student._id]), category: "fees",
    title: tt("A scholarship was awarded to {first}", { first: student.user.firstName }),
    body: tt("{name} ({value} off) has been awarded to {full} for {year}. It is taken off the fees automatically.", { name: b.name, value: describe(s), full: nameOf(student), year: year.label }),
    link: "/dashboard/fees", dedupeKey: `scholarship:${s._id}`,
  });
  res.status(201).json({ success: true, message: "Scholarship awarded", data: { id: s._id, applied } });
});

// GET /api/scholarships?status=&studentId=&academicYearId=&reviewDue=1&search=
export const list = asyncHandler(async (req, res) => {
  const q = req.query;
  const filter = {};
  if (["active", "suspended", "ended"].includes(q.status)) filter.status = q.status;
  if (q.studentId && !bad(q.studentId)) filter.student = q.studentId;
  if (q.academicYearId && !bad(q.academicYearId)) filter.academicYearId = q.academicYearId;
  if (q.reviewDue === "1") { const soon = new Date(schoolToday().getTime() + 30 * 864e5); filter.status = "active"; filter.reviewDate = { $ne: null, $lte: soon }; }
  const rows = await withStudent(Scholarship.find(filter).sort({ createdAt: -1 }).limit(300));
  const needle = String(q.search ?? "").trim().toLowerCase();
  const items = rows.filter((s) => !needle || `${nameOf(s.student)} ${s.student?.studentId} ${s.name}`.toLowerCase().includes(needle)).map((s) => view(s, s.student));
  res.json({ success: true, data: { items } });
});

// GET /api/scholarships/summary?academicYearId=
export const summary = asyncHandler(async (req, res) => {
  const filter = req.query.academicYearId && !bad(req.query.academicYearId) ? { academicYearId: req.query.academicYearId } : {};
  const rows = await Scholarship.find(filter);
  const by = {};
  for (const s of rows) {
    const c = (by[s.category] ??= { category: s.category, awards: 0, active: 0, applied: 0 });
    c.awards++; if (s.status === "active") c.active++; c.applied = Math.round((c.applied + totalApplied(s)) * 100) / 100;
  }
  const soon = new Date(schoolToday().getTime() + 30 * 864e5);
  res.json({ success: true, data: {
    awards: rows.length, active: rows.filter((s) => s.status === "active").length, totalApplied: Math.round(rows.reduce((n, s) => n + totalApplied(s), 0) * 100) / 100,
    reviewsDue: rows.filter((s) => s.status === "active" && s.reviewDate && s.reviewDate <= soon).length, byCategory: Object.values(by),
  } });
});

// PATCH /api/scholarships/:id   (changes affect invoices issued from now on)
export const update = asyncHandler(async (req, res) => {
  const s = await load(req.params.id);
  const b = req.body;
  const next = { kind: b.kind ?? s.kind, value: b.value ?? s.value };
  if (next.kind === "percent" && next.value > 100) throw ApiError.badRequest("A percentage can't be more than 100");
  for (const k of ["name", "category", "sponsor", "kind", "value", "capPerInvoice", "conditions", "reviewDate", "notes"]) if (b[k] !== undefined) s[k] = b[k];
  if (b.covers) s.covers = [...new Set(b.covers)];
  if (b.termIds) {
    const year = (await SchoolSettings.getSettings()).academicYears.id(s.academicYearId);
    if (b.termIds.some((t) => !year?.terms.id(t))) throw ApiError.badRequest("One of those terms isn't in that academic year");
    s.termIds = b.termIds;
  }
  await s.save();
  res.json({ success: true, message: "Scholarship updated" });
});

const setStatus = (status, done, noticeTitle) => asyncHandler(async (req, res) => {
  const s = await load(req.params.id);
  if (s.status === status) return res.json({ success: true, message: done });
  if (s.status === "ended" && status !== "ended") throw ApiError.badRequest("An ended scholarship can't be restarted. Award a new one instead.");
  s.status = status;
  await s.save();
  const student = await Student.findById(s.student).populate("user", "firstName lastName");
  await notifySafe({
    users: await guardianUserIds([s.student]), category: "fees",
    title: tt(noticeTitle, { first: student?.user?.firstName ?? "" }),
    body: tt("The scholarship {name} for {full} is now {status}.{reason}", { name: s.name, full: nameOf(student), status: tt(status), reason: req.body?.reason ? ` ${req.body.reason}` : "" }),
    link: "/dashboard/fees", dedupeKey: `scholarship-${status}:${s._id}:${Date.now()}`,
  });
  res.json({ success: true, message: done });
});
export const suspend = setStatus("suspended", "Scholarship suspended", "A scholarship for {first} was paused");
export const reinstate = setStatus("active", "Scholarship reinstated", "A scholarship for {first} is active again");
export const end = setStatus("ended", "Scholarship ended", "A scholarship for {first} has ended");

// POST /api/scholarships/:id/apply   (to the student's existing unpaid invoices)
export const applyNow = asyncHandler(async (req, res) => {
  const s = await load(req.params.id);
  if (s.status !== "active") throw ApiError.badRequest("Only an active scholarship can be applied.");
  const applied = await applyToExisting(s, req.user);
  res.json({ success: true, message: applied.length ? `Applied to ${applied.length} invoice${applied.length === 1 ? "" : "s"}` : "Nothing to apply: no unpaid invoices need it.", data: { applied } });
});

// GET /api/scholarships/student/:studentId   (a parent, the student, or staff who may see the student)
export const forStudent = asyncHandler(async (req, res) => {
  const student = bad(req.params.studentId) ? null : await Student.findById(req.params.studentId).populate("user", "firstName lastName").populate("guardians.parent", "_id").populate("class", "name");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  const rows = await Scholarship.find({ student: student._id }).sort({ createdAt: -1 });
  res.json({ success: true, data: { items: rows.map((s) => view(s, null, { staff: false })) } });
});
