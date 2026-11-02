import LeavePolicy from "../models/LeavePolicy.js";
import LeaveRequest from "../models/LeaveRequest.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { emit } from "../utils/domainEvents.js";
import { LEAVE_TYPES } from "../utils/leaveTypes.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { dayKey } from "../utils/timetable.js";
import { closureDays } from "./calendarService.js";

const DAY = 86_400_000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

/** People who can approve or reject leave. Nobody can decide their own. */
export const APPROVER_ROLES = [ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const isApprover = (user) => APPROVER_ROLES.includes(user.role);

/** The working days (Mon–Fri, not a whole-school holiday) between two dates inclusive, as yyyy-mm-dd. */
export async function workingDays(start, end) {
  const from = dayKey(start);
  const to = dayKey(end);
  const closed = await closureDays(from, to);
  const days = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY) {
    const dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6 || closed.has(iso(t))) continue;
    days.push(iso(t));
  }
  return days;
}

const byYear = (days) => days.reduce((m, d) => m.set(d.slice(0, 4), (m.get(d.slice(0, 4)) ?? 0) + 1), new Map());

/** Days taken (approved) and waiting (pending) per type for a calendar year, with what's left of the entitlement. */
export async function balances(staffId, year, { excludeId } = {}) {
  const [policy, requests] = await Promise.all([
    LeavePolicy.resolved(),
    LeaveRequest.find({ staff: staffId, status: { $in: ["pending", "approved"] }, ...(excludeId ? { _id: { $ne: excludeId } } : {}), days: { $regex: `^${year}-` } }),
  ]);
  return Object.fromEntries(
    Object.entries(LEAVE_TYPES).map(([id, t]) => {
      const mine = requests.filter((r) => r.type === id);
      const count = (status) => mine.filter((r) => r.status === status).reduce((s, r) => s + r.days.filter((d) => d.startsWith(`${year}-`)).length, 0);
      const entitlement = policy[id];
      const used = count("approved");
      const pending = count("pending");
      return [id, { label: t.label, paid: t.paid, entitlement, used, pending, remaining: entitlement === null ? null : Math.max(entitlement - used - pending, 0) }];
    })
  );
}

async function assertWithinBalance(staffId, type, days, { excludeId, countPending = true } = {}) {
  const policy = await LeavePolicy.resolved();
  if (policy[type] === null) return;
  for (const [year, count] of byYear(days)) {
    const b = (await balances(staffId, year, { excludeId }))[type];
    const available = policy[type] - b.used - (countPending ? b.pending : 0);
    if (count > available) {
      throw ApiError.badRequest(`That's ${count} working day${count === 1 ? "" : "s"} of ${LEAVE_TYPES[type].label.toLowerCase()} in ${year}, but only ${Math.max(available, 0)} ${available === 1 ? "is" : "are"} left of the ${policy[type]} allowed.`);
    }
  }
}

async function assertNoOverlap(staffId, start, end, excludeId) {
  const clash = await LeaveRequest.findOne({
    staff: staffId, status: { $in: ["pending", "approved"] }, startDate: { $lte: end }, endDate: { $gte: start },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });
  if (clash) throw ApiError.conflict(`You already have ${clash.status === "approved" ? "approved" : "requested"} leave from ${iso(clash.startDate)} to ${iso(clash.endDate)} that overlaps these dates.`);
}

export async function requestLeave(user, staff, { type, startDate, endDate, reason }) {
  const start = dayKey(startDate);
  const end = dayKey(endDate);
  if (end < start) throw ApiError.badRequest("The end date can't be before the start date");
  const today = schoolToday();
  const earliest = new Date(today.getTime() - LEAVE_TYPES[type].backdateDays * DAY);
  if (start < earliest) {
    throw ApiError.badRequest(LEAVE_TYPES[type].backdateDays ? `${LEAVE_TYPES[type].label} can be requested up to ${LEAVE_TYPES[type].backdateDays} days after the fact` : "Leave can't start in the past");
  }
  if ((end - start) / DAY > 366) throw ApiError.badRequest("Leave can't be longer than a year");

  const days = await workingDays(start, end);
  if (days.length === 0) throw ApiError.badRequest("Those dates have no working days in them (weekends and school holidays don't count)");
  await assertNoOverlap(staff._id, start, end);
  await assertWithinBalance(staff._id, type, days);

  const request = await LeaveRequest.create({ staff: staff._id, user: user._id, type, startDate: start, endDate: end, days, reason });
  await emit("leave.requested", { requestId: request._id });
  return request;
}

/** Approve or reject a pending request. Not your own; and approval re-checks the balance in case things changed. */
export async function decide(request, approver, { decision, note }) {
  if (String(request.user) === String(approver._id)) throw ApiError.forbidden("You can't decide your own leave request. Someone else needs to.");
  if (request.status !== "pending") throw ApiError.conflict(`This request has already been ${request.status}`);
  if (decision === "approve") {
    await assertNoOverlap(request.staff, request.startDate, request.endDate, request._id);
    await assertWithinBalance(request.staff, request.type, request.days, { excludeId: request._id, countPending: false });
  }
  const done = await LeaveRequest.findOneAndUpdate(
    { _id: request._id, status: "pending" },
    { $set: { status: decision === "approve" ? "approved" : "rejected", decidedBy: approver._id, decidedAt: new Date(), decisionNote: note || undefined } },
    { new: true }
  );
  if (!done) throw ApiError.conflict("This request has just been decided by someone else");
  await emit("leave.decided", { requestId: done._id });
  return done;
}

/** The requester can withdraw a pending request, or approved leave that hasn't started; approvers can revoke approved leave. */
export async function cancel(request, user, note) {
  const mine = String(request.user) === String(user._id);
  if (!mine && !isApprover(user)) throw ApiError.forbidden();
  if (!["pending", "approved"].includes(request.status)) throw ApiError.conflict(`This request is already ${request.status}`);
  if (mine && !isApprover(user) && request.status === "approved" && request.startDate <= schoolToday()) {
    throw ApiError.conflict("Leave that has already started can't be cancelled here. Ask HR.");
  }
  const wasApproved = request.status === "approved";
  const done = await LeaveRequest.findOneAndUpdate(
    { _id: request._id, status: request.status },
    { $set: { status: "cancelled", decidedBy: user._id, decidedAt: new Date(), decisionNote: note || undefined } },
    { new: true }
  );
  if (!done) throw ApiError.conflict("This request has just changed. Refresh and try again.");
  if (!mine) await emit("leave.revoked", { requestId: done._id, wasApproved });
  return done;
}

/** Who should hear about a new request: HR, or the administrators if there is no HR manager. */
export async function approversToNotify(excludeUserId) {
  const hr = await User.find({ role: ROLES.HR_MANAGER, isActive: true, _id: { $ne: excludeUserId } }).distinct("_id");
  if (hr.length) return hr;
  return User.find({ role: { $in: [ROLES.ADMIN, ROLES.SUPER_ADMIN] }, isActive: true, _id: { $ne: excludeUserId } }).distinct("_id");
}
