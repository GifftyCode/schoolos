import Visitor from "../models/Visitor.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { schoolToday } from "../utils/schoolDate.js";
import { HOST_ROLES, authorisedCollectors, cancelExpected, checkIn, checkOut, deny, expectVisitor, present, purgeOld } from "../services/visitors.js";

const DAY = 864e5;

// GET /api/visitors/desk   (the gate: who is here now, who is expected today)
export const desk = asyncHandler(async (req, res) => {
  const start = schoolToday();
  const [onSite, expected, leftToday] = await Promise.all([
    Visitor.find({ status: "on_site" }).sort({ checkedInAt: 1 }).limit(500),
    Visitor.find({ status: "expected", expectedAt: { $gte: start, $lt: new Date(start.getTime() + DAY) } }).sort({ expectedAt: 1 }).limit(200),
    Visitor.countDocuments({ status: "left", checkedOutAt: { $gte: start } }),
  ]);
  res.json({ success: true, data: { onSite: await present(onSite), expected: await present(expected), leftToday } });
});

// GET /api/visitors?from=&to=&status=&search=&page=
export const log = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const q = req.query;
  const filter = {};
  if (["expected", "on_site", "left", "denied", "cancelled"].includes(q.status)) filter.status = q.status;
  const range = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from ?? "")) range.$gte = new Date(`${q.from}T00:00:00Z`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to ?? "")) range.$lt = new Date(new Date(`${q.to}T00:00:00Z`).getTime() + DAY);
  if (Object.keys(range).length) filter.$or = [{ checkedInAt: range }, { checkedInAt: null, expectedAt: range }];
  if (q.search) { const rx = new RegExp(String(q.search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); filter.$and = [{ $or: [{ name: rx }, { badge: rx }, { organisation: rx }, { vehiclePlate: rx }] }]; }
  const [rows, total] = await Promise.all([Visitor.find(filter).sort({ checkedInAt: -1, expectedAt: -1, createdAt: -1 }).skip(skip).limit(limit), Visitor.countDocuments(filter)]);
  res.json({ success: true, data: paginatedResponse({ items: await present(rows), total, page, limit }) });
});

// GET /api/visitors/mine   (a member of staff: the visitors they are expecting or have had)
export const mine = asyncHandler(async (req, res) => {
  const rows = await Visitor.find({ host: req.user._id, $or: [{ status: { $in: ["expected", "on_site"] } }, { status: { $in: ["left", "denied", "cancelled"] }, updatedAt: { $gte: new Date(Date.now() - 14 * DAY) } }] }).sort({ expectedAt: -1, checkedInAt: -1 }).limit(100);
  res.json({ success: true, data: { items: await present(rows) } });
});

// GET /api/visitors/hosts?search=
export const hosts = asyncHandler(async (req, res) => {
  const needle = String(req.query.search ?? "").trim();
  const filter = { isActive: true, role: { $in: HOST_ROLES } };
  if (needle) { const rx = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); filter.$or = [{ firstName: rx }, { lastName: rx }]; }
  const users = await User.find(filter).select("firstName lastName role").sort({ firstName: 1 }).limit(30);
  res.json({ success: true, data: { hosts: users.map((u) => ({ id: u._id, name: `${u.firstName} ${u.lastName}`, role: u.role })) } });
});

// GET /api/visitors/students?search=   (just enough for the gate to pick the child being collected; not the student directory)
export const findStudents = asyncHandler(async (req, res) => {
  const needle = String(req.query.search ?? "").trim();
  if (needle.length < 2) return res.json({ success: true, data: { students: [] } });
  const rx = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const users = await User.find({ role: "student", isActive: true, $or: [{ firstName: rx }, { lastName: rx }] }).select("_id firstName lastName").limit(40);
  const students = await Student.find({ status: "active", $or: [{ user: { $in: users.map((u) => u._id) } }, { studentId: rx }] }).populate("user", "firstName lastName").populate("class", "name").limit(10);
  res.json({ success: true, data: { students: students.map((s) => ({ id: s._id, name: `${s.user.firstName} ${s.user.lastName}`, studentId: s.studentId, className: s.class?.name ?? "" })) } });
});

// GET /api/visitors/collectors/:studentId
export const collectors = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await authorisedCollectors(req.params.studentId) });
});

// POST /api/visitors/expect
export const expect = asyncHandler(async (req, res) => {
  const v = await expectVisitor(req.user, req.body);
  res.status(201).json({ success: true, message: "The gate has been told to expect them", data: { id: v._id } });
});

// POST /api/visitors/check-in
export const signIn = asyncHandler(async (req, res) => {
  const v = await checkIn(req.user, req.body);
  res.status(201).json({ success: true, message: "Signed in", data: { visitor: (await present([v]))[0] } });
});

// POST /api/visitors/:id/check-out
export const signOut = asyncHandler(async (req, res) => {
  const v = await checkOut(req.user, req.params.id);
  res.json({ success: true, message: "Signed out", data: { visitor: (await present([v]))[0] } });
});

// POST /api/visitors/:id/deny
export const turnAway = asyncHandler(async (req, res) => {
  await deny(req.user, req.params.id, req.body.reason);
  res.json({ success: true, message: "Recorded" });
});

// POST /api/visitors/:id/cancel
export const cancel = asyncHandler(async (req, res) => {
  await cancelExpected(req.user, req.params.id);
  res.json({ success: true, message: "Cancelled" });
});

// POST /api/visitors/purge   { months }
export const purge = asyncHandler(async (req, res) => {
  const n = await purgeOld(req.body.months);
  if (n === undefined) throw ApiError.badRequest("Nothing to do");
  res.json({ success: true, message: `Removed personal details from ${n} old visit${n === 1 ? "" : "s"}`, data: { anonymised: n } });
});
