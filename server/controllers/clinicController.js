import mongoose from "mongoose";
import ClinicStockItem from "../models/ClinicStockItem.js";
import ClinicVisit from "../models/ClinicVisit.js";
import Immunisation from "../models/Immunisation.js";
import Student from "../models/Student.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { zonedToUtc } from "../utils/ical.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { notifyFamily, recordVisit, stockAlerts } from "../services/clinic.js";

const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const isAdmin = (u) => [ROLES.ADMIN, ROLES.SUPER_ADMIN].includes(u.role);
const dayStart = (ymd) => zonedToUtc(new Date(`${ymd}T00:00:00Z`), "00:00", env.DEFAULT_TIMEZONE);

const visitOut = (v, extra = {}) => ({
  _id: v._id, visitedAt: v.visitedAt, complaint: v.complaint, symptoms: v.symptoms || "", temperature: v.temperature ?? null, pulse: v.pulse ?? null,
  assessment: v.assessment || "", treatment: v.treatment || "", medications: v.medications.map((m) => ({ name: m.name, dose: m.dose || "", quantity: m.quantity ?? null })),
  outcome: v.outcome, notes: v.notes || "", followUpDate: iso(v.followUpDate), parentNotifiedAt: v.parentNotifiedAt || null, editedAt: v.editedAt || null, createdAt: v.createdAt, ...extra,
});
const studentRef = (s) => (s?.user ? { id: sid(s), name: `${s.user.firstName} ${s.user.lastName}`, studentId: s.studentId, className: s.class?.name ?? s.yearGroup ?? "" } : null);
/** For queries on ClinicVisit: fill in the student on each visit. */
const withStudent = (q) => q.populate({ path: "student", select: "studentId yearGroup class user", populate: [{ path: "user", select: "firstName lastName" }, { path: "class", select: "name" }] });

/** For queries on Student itself: fill in the name and class. */
const withUser = (q) => q.populate("user", "firstName lastName").populate("class", "name");

const flags = (s) => ({ allergies: s.allergies || "", conditions: s.health?.conditions || "", medications: s.health?.medications || "" });

// GET /api/clinic/students?q=
export const findStudents = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { students: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const all = await withUser(Student.find({ status: "active" }));
  const students = all.filter((s) => s.user && (re.test(`${s.user.firstName} ${s.user.lastName}`) || re.test(s.studentId))).slice(0, 12).map((s) => ({ ...studentRef(s), ...flags(s) }));
  res.json({ success: true, data: { students } });
});

// GET /api/clinic/students/:id — everything the nurse needs when a child walks in
export const studentSummary = asyncHandler(async (req, res) => {
  const s = await withUser(Student.findById(oid(req.params.id, "Student"))).populate({ path: "guardians.parent", select: "firstName lastName phone" });
  if (!s) throw ApiError.notFound("Student not found");
  const [visits, shots] = await Promise.all([ClinicVisit.find({ student: s._id }).sort({ visitedAt: -1 }).limit(15), Immunisation.find({ student: s._id }).sort({ dateGiven: -1 })]);
  res.json({ success: true, data: {
    student: { ...studentRef(s), dateOfBirth: iso(s.dateOfBirth), gender: s.gender, bloodGroup: s.health?.bloodGroup || "", genotype: s.health?.genotype || "", dietaryNotes: s.health?.dietaryNotes || "", doctorName: s.health?.doctorName || "", doctorPhone: s.health?.doctorPhone || "", ...flags(s) },
    contacts: [...s.guardians.map((g) => ({ name: `${g.parent.firstName} ${g.parent.lastName}`, relationship: g.relationship || "Guardian", phone: g.parent.phone || "" })), ...(s.emergencyContactName ? [{ name: s.emergencyContactName, relationship: "Emergency contact", phone: s.emergencyContactPhone || "" }] : [])],
    pickup: s.authorisedPickup ?? [],
    visits: visits.map((v) => visitOut(v)),
    immunisations: shots.map((i) => ({ _id: i._id, vaccine: i.vaccine, dose: i.dose || "", dateGiven: iso(i.dateGiven), batch: i.batch || "", notes: i.notes || "" })),
  } });
});

// POST /api/clinic/visits
export const createVisit = asyncHandler(async (req, res) => {
  const v = await recordVisit(req.body, req.user);
  res.status(201).json({ success: true, message: v.parentNotifiedAt ? "Visit recorded and the family told" : "Visit recorded", data: { visit: visitOut(v) } });
});

// GET /api/clinic/visits?date=&student=&outcome=&page=
export const listVisits = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.student) filter.student = oid(req.query.student, "Student");
  else {
    const ymd = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : schoolToday().toISOString().slice(0, 10);
    const start = dayStart(ymd);
    filter.visitedAt = { $gte: start, $lt: new Date(start.getTime() + 86_400_000) };
  }
  if (req.query.outcome) filter.outcome = String(req.query.outcome);
  const [rows, total] = await Promise.all([withStudent(ClinicVisit.find(filter).sort({ visitedAt: -1 }).skip(skip).limit(limit)).populate("recordedBy", "firstName lastName"), ClinicVisit.countDocuments(filter)]);
  res.json({ success: true, data: paginatedResponse({ items: rows.map((v) => visitOut(v, { student: studentRef(v.student), recordedBy: v.recordedBy ? `${v.recordedBy.firstName} ${v.recordedBy.lastName}` : "" })), total, page, limit }) });
});

// PATCH /api/clinic/visits/:id — corrections only: by who recorded it, within a day (administrators any time)
export const editVisit = asyncHandler(async (req, res) => {
  const v = await ClinicVisit.findById(oid(req.params.id, "Visit"));
  if (!v) throw ApiError.notFound("Visit not found");
  const mine = sid(v.recordedBy) === sid(req.user);
  if (!isAdmin(req.user) && !(mine && Date.now() - v.createdAt.getTime() < 86_400_000)) throw ApiError.forbidden("A visit can only be corrected by whoever recorded it, within a day of recording it.");
  v.set({ ...req.body, editedAt: new Date(), editedBy: req.user._id });
  await v.save();
  res.json({ success: true, message: "Corrected", data: { visit: visitOut(v) } });
});

// POST /api/clinic/visits/:id/notify — tell the family (again, or when it wasn't automatic)
export const notifyVisit = asyncHandler(async (req, res) => {
  const v = await ClinicVisit.findById(oid(req.params.id, "Visit"));
  if (!v) throw ApiError.notFound("Visit not found");
  const r = await notifyFamily(v);
  res.json({ success: true, message: r?.notified ? "Family told" : "The family had already been told", data: { notified: r?.notified ?? 0 } });
});

// ── Immunisations ─────────────────────────────────────────────────────────────
export const addImmunisation = asyncHandler(async (req, res) => {
  if (!(await Student.exists({ _id: oid(req.params.id, "Student") }))) throw ApiError.notFound("Student not found");
  const i = await Immunisation.create({ ...req.body, dateGiven: new Date(`${req.body.dateGiven}T00:00:00Z`), student: req.params.id, recordedBy: req.user._id });
  res.status(201).json({ success: true, message: "Vaccination recorded", data: { id: sid(i) } });
});
export const removeImmunisation = asyncHandler(async (req, res) => {
  const i = await Immunisation.findByIdAndDelete(oid(req.params.id, "Record"));
  if (!i) throw ApiError.notFound("Record not found");
  res.json({ success: true, message: "Removed" });
});

// ── Stock ─────────────────────────────────────────────────────────────────────
const stockOut = (i) => ({ id: sid(i), name: i.name, unit: i.unit, quantity: i.quantity, reorderLevel: i.reorderLevel, expiryDate: iso(i.expiryDate), batch: i.batch || "", notes: i.notes || "", low: i.reorderLevel > 0 && i.quantity <= i.reorderLevel, expired: Boolean(i.expiryDate && i.expiryDate < schoolToday()) });
export const listStock = asyncHandler(async (req, res) => res.json({ success: true, data: { items: (await ClinicStockItem.find().sort({ name: 1 })).map(stockOut), alerts: await stockAlerts() } }));
export const createStock = asyncHandler(async (req, res) => {
  try {
    const i = await ClinicStockItem.create({ ...req.body, log: req.body.quantity > 0 ? [{ delta: req.body.quantity, reason: "Opening stock", by: req.user._id }] : [] });
    res.status(201).json({ success: true, message: "Added", data: { item: stockOut(i) } });
  } catch (e) { throw e.code === 11000 ? ApiError.conflict("That medicine is already on the list") : e; }
});
export const updateStock = asyncHandler(async (req, res) => {
  try {
    const i = await ClinicStockItem.findByIdAndUpdate(oid(req.params.id, "Medicine"), { $set: req.body }, { new: true });
    if (!i) throw ApiError.notFound("Medicine not found");
    res.json({ success: true, message: "Saved", data: { item: stockOut(i) } });
  } catch (e) { throw e.code === 11000 ? ApiError.conflict("That medicine is already on the list") : e; }
});
export const adjustStock = asyncHandler(async (req, res) => {
  const { delta, reason } = req.body;
  const i = await ClinicStockItem.findOneAndUpdate(
    { _id: oid(req.params.id, "Medicine"), ...(delta < 0 ? { quantity: { $gte: -delta } } : {}) },
    { $inc: { quantity: delta }, $push: { log: { delta, reason, by: req.user._id, at: new Date() } } }, { new: true }
  );
  if (!i) {
    if (!(await ClinicStockItem.exists({ _id: req.params.id }))) throw ApiError.notFound("Medicine not found");
    throw ApiError.badRequest("There isn't that much in stock to remove.");
  }
  res.json({ success: true, message: "Stock updated", data: { item: stockOut(i) } });
});

// ── Stats ─────────────────────────────────────────────────────────────────────
export const stats = asyncHandler(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 14, 1), 90);
  const since = new Date(Date.now() - days * 86_400_000);
  const [perDay, complaints, outcomes, repeat, todayCount] = await Promise.all([
    ClinicVisit.aggregate([{ $match: { visitedAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$visitedAt", timezone: env.DEFAULT_TIMEZONE } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    ClinicVisit.aggregate([{ $match: { visitedAt: { $gte: since } } }, { $group: { _id: { $toLower: "$complaint" }, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    ClinicVisit.aggregate([{ $match: { visitedAt: { $gte: since } } }, { $group: { _id: "$outcome", n: { $sum: 1 } } }]),
    ClinicVisit.aggregate([{ $match: { visitedAt: { $gte: since } } }, { $group: { _id: "$student", n: { $sum: 1 } } }, { $match: { n: { $gte: 3 } } }, { $sort: { n: -1 } }, { $limit: 10 }]),
    ClinicVisit.countDocuments({ visitedAt: { $gte: dayStart(schoolToday().toISOString().slice(0, 10)) } }),
  ]);
  const students = await withUser(Student.find({ _id: { $in: repeat.map((r) => r._id) } }));
  const byId = new Map(students.map((s) => [sid(s), s]));
  res.json({ success: true, data: { days, today: todayCount, perDay: perDay.map((d) => ({ date: d._id, visits: d.n })), complaints: complaints.map((c) => ({ complaint: c._id, visits: c.n })),
    outcomes: Object.fromEntries(outcomes.map((o) => [o._id, o.n])), frequentVisitors: repeat.map((r) => ({ student: studentRef(byId.get(sid(r._id))), visits: r.n })).filter((r) => r.student) } });
});

// ── Families ──────────────────────────────────────────────────────────────────
// GET /api/clinic/me — a parent sees what the clinic did for their own children
export const mine = asyncHandler(async (req, res) => {
  const kids = await Student.find({ "guardians.parent": req.user._id }).populate("user", "firstName lastName");
  const children = await Promise.all(kids.map(async (k) => ({
    student: { id: sid(k), name: `${k.user.firstName} ${k.user.lastName}` },
    // The nurse's private notes stay private; everything the family needs to know is in the rest.
    visits: (await ClinicVisit.find({ student: k._id }).sort({ visitedAt: -1 }).limit(30)).map((v) => { const { notes, ...open } = visitOut(v); void notes; return open; }),
    immunisations: (await Immunisation.find({ student: k._id }).sort({ dateGiven: -1 })).map((i) => ({ _id: i._id, vaccine: i.vaccine, dose: i.dose || "", dateGiven: iso(i.dateGiven) })),
  })));
  res.json({ success: true, data: { children } });
});
