import Compensation from "../models/Compensation.js";
import LeaveRequest from "../models/LeaveRequest.js";
import PayrollRun from "../models/PayrollRun.js";
import PayrollSettings from "../models/PayrollSettings.js";
import Staff from "../models/Staff.js";
import { ApiError } from "../utils/ApiError.js";
import { emit } from "../utils/domainEvents.js";
import { computePay } from "../utils/payrollMath.js";
import { workingDays } from "./leave.js";
import { env } from "../config/env.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sid = (x) => String(x?._id ?? x);

export const monthBounds = (period) => {
  const [y, m] = period.split("-").map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 0)) };
};

/** The pay terms in force during a month: the latest record that started on or before its last day. */
export const compensationFor = (staffId, period) =>
  Compensation.findOne({ staff: staffId, effectiveFrom: { $lte: monthBounds(period).end } }).sort({ effectiveFrom: -1 });

function toLine(staff, user, comp, pay, adjustments, unpaidDays) {
  const p = staff.payroll ?? {};
  return {
    staff: staff._id, user: user._id, name: `${user.firstName} ${user.lastName}`, staffId: staff.staffId, jobTitle: staff.jobTitle, department: staff.department,
    tin: p.tin, pfa: p.pfa, rsaPin: p.rsaPin, nhf: Boolean(p.nhf), bank: { name: p.bankName, accountNumber: p.accountNumber, accountName: p.accountName },
    basic: pay.basic, housing: pay.housing, transport: pay.transport, allowances: pay.allowances, extraEarnings: pay.extraEarnings, gross: pay.gross,
    unpaidDays, unpaidLeave: pay.unpaidLeave, pension: pay.pension, nhfAmount: pay.nhf, paye: pay.paye, otherDeductions: pay.otherDeductions, deductions: pay.deductions,
    net: pay.net, employerPension: pay.employerPension, annualTaxable: pay.annualTaxable, adjustments,
  };
}

export function totalsOf(lines) {
  const sum = (k) => round2(lines.reduce((t, l) => t + (l[k] ?? 0), 0));
  return { gross: sum("gross"), deductions: sum("deductions"), net: sum("net"), paye: sum("paye"), pension: sum("pension"), employerPension: sum("employerPension"), headcount: lines.length };
}

/** Unpaid-leave days approved within a month, per staff id. */
async function unpaidDaysByStaff(period) {
  const requests = await LeaveRequest.find({ status: "approved", type: "unpaid", days: { $regex: `^${period}-` } });
  const map = new Map();
  for (const r of requests) map.set(sid(r.staff), (map.get(sid(r.staff)) ?? 0) + r.days.filter((d) => d.startsWith(`${period}-`)).length);
  return map;
}

/** Everyone who should be paid for a month, worked out fresh. `keep` carries over one-off adjustments by staff id. */
export async function buildLines(period, keep = new Map()) {
  const { start, end } = monthBounds(period);
  const [settings, staffList, unpaid, days] = await Promise.all([
    PayrollSettings.current(),
    Staff.find({ status: { $ne: "inactive" } }).populate("user", "firstName lastName isActive"),
    unpaidDaysByStaff(period),
    workingDays(start, end),
  ]);
  const lines = [];
  const skipped = [];
  for (const staff of staffList) {
    if (!staff.user?.isActive) continue;
    const comp = await compensationFor(staff._id, period);
    if (!comp) {
      skipped.push({ staff: staff._id, name: `${staff.user.firstName} ${staff.user.lastName}`, reason: "No pay set up yet" });
      continue;
    }
    const adjustments = keep.get(sid(staff)) ?? [];
    const unpaidDays = unpaid.get(sid(staff)) ?? 0;
    const pay = computePay(comp, { nhf: staff.payroll?.nhf, adjustments, unpaidDays, workingDays: days.length }, settings);
    lines.push(toLine(staff, staff.user, comp, pay, adjustments, unpaidDays));
  }
  lines.sort((a, b) => a.name.localeCompare(b.name));
  return { lines, skipped, workingDays: days.length };
}

export async function createRun(period, user) {
  if (await PayrollRun.exists({ period })) throw ApiError.conflict(`Payroll for ${period} has already been started`);
  const built = await buildLines(period);
  if (built.lines.length === 0) throw ApiError.badRequest("Nobody has pay set up yet, so there's nothing to run. Add salaries under Staff pay first.");
  return PayrollRun.create({ period, lines: built.lines, skipped: built.skipped, workingDays: built.workingDays, totals: totalsOf(built.lines), createdBy: user._id });
}

const assertDraft = (run) => { if (run.status !== "draft") throw ApiError.conflict("This payroll has been approved and is locked"); };

/** Recompute every line from current pay, leave and settings, keeping the one-off adjustments. */
export async function recalculate(run) {
  assertDraft(run);
  const keep = new Map(run.lines.map((l) => [sid(l.staff), l.adjustments.map((a) => ({ label: a.label, amount: a.amount }))]));
  const built = await buildLines(run.period, keep);
  run.lines = built.lines;
  run.skipped = built.skipped;
  run.workingDays = built.workingDays;
  run.totals = totalsOf(built.lines);
  await run.save();
  return run;
}

/** Replace one person's one-off earnings/deductions (+ earns, - deducts) and recompute their line. */
export async function setAdjustments(run, staffId, adjustments) {
  assertDraft(run);
  const idx = run.lines.findIndex((l) => sid(l.staff) === staffId);
  if (idx < 0) throw ApiError.notFound("That person isn't in this payroll");
  const keep = new Map(run.lines.map((l) => [sid(l.staff), l.adjustments.map((a) => ({ label: a.label, amount: a.amount }))]));
  keep.set(staffId, adjustments);
  const built = await buildLines(run.period, keep);
  const fresh = built.lines.find((l) => sid(l.staff) === staffId);
  if (!fresh) throw ApiError.conflict("That person no longer has pay set up. Recalculate the payroll.");
  run.lines[idx] = fresh;
  run.totals = totalsOf(run.lines);
  await run.save();
  return run;
}

/** Lock a draft. Someone other than its preparer must do it, and nobody may be left owing money. */
export async function approve(run, approver) {
  if (run.status !== "draft") throw ApiError.conflict(`This payroll is already ${run.status}`);
  if (String(run.createdBy) === String(approver._id)) throw ApiError.forbidden("You prepared this payroll, so someone else needs to approve it.");
  const negative = run.lines.filter((l) => l.net < 0);
  if (negative.length) throw ApiError.badRequest(`${negative.map((l) => l.name).join(", ")} would be paid a negative amount. Fix their deductions first.`);
  // Pay figures are exactly what the approver reviewed. Bank and pension details are refreshed, in case they were corrected meanwhile.
  const staff = await Staff.find({ _id: { $in: run.lines.map((l) => l.staff) } }).select("payroll");
  const byId = new Map(staff.map((s) => [sid(s), s.payroll ?? {}]));
  const lines = run.lines.map((l) => {
    const p = byId.get(sid(l.staff)) ?? {};
    return { ...l.toObject(), tin: p.tin, pfa: p.pfa, rsaPin: p.rsaPin, bank: { name: p.bankName, accountNumber: p.accountNumber, accountName: p.accountName } };
  });
  const done = await PayrollRun.findOneAndUpdate({ _id: run._id, status: "draft" }, { $set: { lines, status: "approved", approvedBy: approver._id, approvedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This payroll has just been approved by someone else");
  await emit("payroll.approved", { runId: done._id });
  return done;
}

export async function markPaid(run, user, { reference, paidAt }) {
  if (run.status === "draft") throw ApiError.conflict("Approve the payroll before marking it paid");
  const done = await PayrollRun.findOneAndUpdate(
    { _id: run._id, status: "approved" },
    { $set: { status: "paid", paidBy: user._id, paidAt: paidAt ? new Date(paidAt) : new Date(), paymentReference: reference || undefined } },
    { new: true }
  );
  if (!done) throw ApiError.conflict("This payroll has already been marked paid");
  return done;
}

/** The bank transfer schedule for an approved run, as CSV. Cells that a spreadsheet could read as a formula are neutralised. */
export function bankCsv(run, currency = env.DEFAULT_CURRENCY) {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [["Staff ID", "Account name", "Bank", "Account number", `Amount (${currency})`, "Narration"]];
  const narration = `Salary ${run.period}`;
  for (const l of run.lines) rows.push([l.staffId, l.bank?.accountName || l.name, l.bank?.name || "", l.bank?.accountNumber || "", l.net.toFixed(2), narration]);
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
