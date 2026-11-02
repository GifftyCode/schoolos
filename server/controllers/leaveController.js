import mongoose from "mongoose";
import LeavePolicy from "../models/LeavePolicy.js";
import LeaveRequest from "../models/LeaveRequest.js";
import Staff from "../models/Staff.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { LEAVE_TYPES } from "../utils/leaveTypes.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { schoolToday } from "../utils/schoolDate.js";
import { dayKey } from "../utils/timetable.js";
import { balances, cancel, decide, isApprover, requestLeave } from "../services/leave.js";

const iso = (d) => new Date(d).toISOString().slice(0, 10);

const toItem = (r) => ({
  _id: r._id, type: r.type, typeLabel: LEAVE_TYPES[r.type]?.label ?? r.type, startDate: iso(r.startDate), endDate: iso(r.endDate),
  workingDays: r.days.length, reason: r.reason || "", status: r.status, decisionNote: r.decisionNote || "", decidedAt: r.decidedAt || null,
  decidedBy: r.decidedBy?.firstName ? `${r.decidedBy.firstName} ${r.decidedBy.lastName}` : null, createdAt: r.createdAt,
  staff: r.staff?.user?.firstName ? { id: String(r.staff._id), name: `${r.staff.user.firstName} ${r.staff.user.lastName}`, jobTitle: r.staff.jobTitle || "", staffId: r.staff.staffId } : undefined,
  mine: undefined,
});

const populate = (q) => q.populate({ path: "staff", select: "staffId jobTitle user", populate: { path: "user", select: "firstName lastName" } }).populate("decidedBy", "firstName lastName");

async function myStaff(user) {
  const staff = await Staff.findOne({ user: user._id });
  if (!staff) throw ApiError.badRequest("You don't have a staff profile yet. Ask HR to set one up before requesting leave.");
  return staff;
}

async function loadRequest(id) {
  const r = mongoose.isValidObjectId(id) ? await LeaveRequest.findById(id) : null;
  if (!r) throw ApiError.notFound("Leave request not found");
  return r;
}

// GET /api/leave/types
export const types = asyncHandler(async (req, res) => {
  const policy = await LeavePolicy.resolved();
  res.json({ success: true, data: { types: Object.entries(LEAVE_TYPES).map(([id, t]) => ({ id, label: t.label, paid: t.paid, entitlement: policy[id], backdateDays: t.backdateDays })) } });
});

// GET /api/leave/balance?year=&staffId=
export const balance = asyncHandler(async (req, res) => {
  const year = /^\d{4}$/.test(req.query.year) ? req.query.year : String(schoolToday().getUTCFullYear());
  let staff;
  if (req.query.staffId && isApprover(req.user)) {
    staff = mongoose.isValidObjectId(req.query.staffId) ? await Staff.findById(req.query.staffId) : null;
    if (!staff) throw ApiError.notFound("Staff member not found");
  } else staff = await myStaff(req.user);
  res.json({ success: true, data: { year, balances: await balances(staff._id, year) } });
});

// GET /api/leave/requests?scope=mine|all&status=&page=&limit=
export const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const all = req.query.scope === "all";
  if (all && !isApprover(req.user)) throw ApiError.forbidden();
  const filter = { ...(all ? {} : { user: req.user._id }), ...(["pending", "approved", "rejected", "cancelled"].includes(req.query.status) ? { status: req.query.status } : {}) };
  const [rows, total] = await Promise.all([
    populate(LeaveRequest.find(filter).sort(all && req.query.status === "pending" ? { createdAt: 1 } : { startDate: -1 }).skip(skip).limit(limit)),
    LeaveRequest.countDocuments(filter),
  ]);
  const items = rows.map((r) => ({ ...toItem(r), mine: String(r.user) === String(req.user._id) }));
  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// POST /api/leave/requests
export const create = asyncHandler(async (req, res) => {
  const staff = await myStaff(req.user);
  const request = await requestLeave(req.user, staff, req.body);
  res.status(201).json({ success: true, message: "Leave requested", data: { request: toItem(request) } });
});

// POST /api/leave/requests/:id/decision
export const decision = asyncHandler(async (req, res) => {
  const done = await decide(await loadRequest(req.params.id), req.user, req.body);
  const r = await populate(LeaveRequest.findById(done._id));
  res.json({ success: true, message: r.status === "approved" ? "Leave approved" : "Leave rejected", data: { request: toItem(r) } });
});

// POST /api/leave/requests/:id/cancel
export const cancelRequest = asyncHandler(async (req, res) => {
  const done = await cancel(await loadRequest(req.params.id), req.user, req.body.note);
  res.json({ success: true, message: "Leave cancelled", data: { request: toItem(await populate(LeaveRequest.findById(done._id))) } });
});

// GET /api/leave/away?date=  — who is off on a day (default today), for planning cover
export const away = asyncHandler(async (req, res) => {
  const date = req.query.date ? dayKey(req.query.date) : schoolToday();
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest("Invalid date");
  const rows = await populate(LeaveRequest.find({ status: "approved", days: iso(date) }).sort({ startDate: 1 }));
  res.json({ success: true, data: { date: iso(date), away: rows.map(toItem) } });
});

// GET /api/leave/policy  /  PUT /api/leave/policy
export const getPolicy = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { entitlements: await LeavePolicy.resolved() } });
});
export const setPolicy = asyncHandler(async (req, res) => {
  const current = await LeavePolicy.findOne();
  const next = { ...(current?.entitlements ?? {}), ...req.body.entitlements };
  await LeavePolicy.findOneAndUpdate({}, { $set: { entitlements: next } }, { upsert: true });
  res.json({ success: true, message: "Leave policy saved", data: { entitlements: await LeavePolicy.resolved() } });
});
