import mongoose from "mongoose";
import Compensation from "../models/Compensation.js";
import PayrollRun from "../models/PayrollRun.js";
import PayrollSettings from "../models/PayrollSettings.js";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { dayKey } from "../utils/timetable.js";
import { renderPayslip } from "../services/pdfReports.js";
import { approve, bankCsv, createRun, markPaid, recalculate, setAdjustments, compensationFor } from "../services/payroll.js";

const sid = (x) => String(x?._id ?? x);
const safe = (s) => String(s).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
const schoolInfo = (s) => ({ name: s.schoolName, address: s.address, phone: s.phone, email: s.email });

const loadRun = async (id) => {
  const run = mongoose.isValidObjectId(id) ? await PayrollRun.findById(id) : null;
  if (!run) throw ApiError.notFound("Payroll not found");
  return run;
};
const loadStaff = async (id) => {
  const staff = mongoose.isValidObjectId(id) ? await Staff.findById(id).populate("user", "firstName lastName email") : null;
  if (!staff) throw ApiError.notFound("Staff member not found");
  return staff;
};

const runItem = (r, { withLines = false } = {}) => ({
  _id: r._id, period: r.period, status: r.status, workingDays: r.workingDays, totals: r.totals, skipped: r.skipped ?? [],
  createdAt: r.createdAt, approvedAt: r.approvedAt || null, paidAt: r.paidAt || null, paymentReference: r.paymentReference || null,
  ...(withLines ? { lines: r.lines.map(lineItem) } : {}),
});
const lineItem = (l) => ({
  staff: sid(l.staff), name: l.name, staffId: l.staffId, jobTitle: l.jobTitle || "", basic: l.basic, housing: l.housing, transport: l.transport,
  allowances: l.allowances, extraEarnings: l.extraEarnings, gross: l.gross, unpaidDays: l.unpaidDays, unpaidLeave: l.unpaidLeave, pension: l.pension,
  nhf: l.nhfAmount, paye: l.paye, otherDeductions: l.otherDeductions, deductions: l.deductions, net: l.net, employerPension: l.employerPension,
  adjustments: l.adjustments, hasBank: Boolean(l.bank?.accountNumber), bankLast4: l.bank?.accountNumber?.slice(-4) ?? null,
});

// ── Settings ──────────────────────────────────────────────────────────────────
export const getSettings = asyncHandler(async (req, res) => {
  const s = await PayrollSettings.current();
  res.json({ success: true, data: { settings: s, confirmed: Boolean(s.confirmedAt) } });
});
export const updateSettings = asyncHandler(async (req, res) => {
  const s = await PayrollSettings.current();
  s.set({ ...req.body, confirmedBy: req.user._id, confirmedAt: new Date() }); // saving is the administrator's confirmation of the figures
  await s.save();
  res.json({ success: true, message: "Payroll rates saved", data: { settings: s, confirmed: true } });
});

// ── Staff pay ─────────────────────────────────────────────────────────────────
// GET /api/payroll/staff
export const listStaffPay = asyncHandler(async (req, res) => {
  const staff = await Staff.find({ status: { $ne: "inactive" } }).populate("user", "firstName lastName isActive").sort({ staffId: 1 });
  const latest = await Compensation.aggregate([{ $sort: { effectiveFrom: -1 } }, { $group: { _id: "$staff", doc: { $first: "$$ROOT" } } }]);
  const byStaff = new Map(latest.map((l) => [sid(l._id), l.doc]));
  const items = staff.filter((s) => s.user?.isActive).map((s) => {
    const c = byStaff.get(sid(s));
    return {
      id: sid(s), staffId: s.staffId, name: `${s.user.firstName} ${s.user.lastName}`, jobTitle: s.jobTitle || "", department: s.department || "",
      monthly: c ? c.basic + c.housing + c.transport + c.allowances.reduce((t, a) => t + a.amount, 0) : null,
      effectiveFrom: c ? c.effectiveFrom : null,
      hasBank: Boolean(s.payroll?.accountNumber), nhf: Boolean(s.payroll?.nhf),
    };
  });
  res.json({ success: true, data: { items } });
});

// GET /api/payroll/staff/:id  — current terms, history and payroll profile
export const getStaffPay = asyncHandler(async (req, res) => {
  const staff = await loadStaff(req.params.id);
  const history = await Compensation.find({ staff: staff._id }).sort({ effectiveFrom: -1 }).limit(20).populate("createdBy", "firstName lastName");
  res.json({ success: true, data: { name: `${staff.user.firstName} ${staff.user.lastName}`, staffId: staff.staffId, profile: staff.payroll ?? {}, history } });
});

// POST /api/payroll/staff/:id/compensation
export const setCompensation = asyncHandler(async (req, res) => {
  const staff = await loadStaff(req.params.id);
  const from = dayKey(req.body.effectiveFrom);
  if (Number.isNaN(from.getTime()) || from.getUTCDate() !== 1) throw ApiError.badRequest("New pay starts at the beginning of a month. Choose the 1st.");
  const latest = await Compensation.findOne({ staff: staff._id }).sort({ effectiveFrom: -1 });
  if (latest && from <= latest.effectiveFrom) throw ApiError.badRequest("That's not after the pay already set. Choose a later month, or ask for the earlier record to be corrected.");
  const locked = await PayrollRun.exists({ status: { $in: ["approved", "paid"] }, period: { $gte: from.toISOString().slice(0, 7) }, "lines.staff": staff._id });
  if (locked) throw ApiError.conflict("A payroll from that month onward has already been approved for this person, so their pay can't change from then.");
  const c = await Compensation.create({ ...req.body, staff: staff._id, effectiveFrom: from, createdBy: req.user._id });
  res.status(201).json({ success: true, message: "Pay saved", data: { compensation: c } });
});

// PUT /api/payroll/staff/:id/profile
export const setProfile = asyncHandler(async (req, res) => {
  const staff = await loadStaff(req.params.id);
  staff.payroll = { ...(staff.payroll?.toObject?.() ?? {}), ...req.body };
  await staff.save();
  res.json({ success: true, message: "Payroll details saved", data: { profile: staff.payroll } });
});

// ── Runs ──────────────────────────────────────────────────────────────────────
export const listRuns = asyncHandler(async (req, res) => {
  const runs = await PayrollRun.find().sort({ period: -1 }).limit(36).select("-lines");
  res.json({ success: true, data: { runs: runs.map((r) => runItem(r)) } });
});
export const create = asyncHandler(async (req, res) => {
  const run = await createRun(req.body.period, req.user);
  res.status(201).json({ success: true, message: "Payroll started", data: { run: runItem(run, { withLines: true }) } });
});
export const getRun = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { run: runItem(await loadRun(req.params.id), { withLines: true }) } });
});
export const recalc = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Payroll recalculated", data: { run: runItem(await recalculate(await loadRun(req.params.id)), { withLines: true }) } });
});
export const adjust = asyncHandler(async (req, res) => {
  const run = await setAdjustments(await loadRun(req.params.id), req.params.staffId, req.body.adjustments);
  res.json({ success: true, message: "Saved", data: { run: runItem(run, { withLines: true }) } });
});
export const approveRun = asyncHandler(async (req, res) => {
  const run = await approve(await loadRun(req.params.id), req.user);
  res.json({ success: true, message: "Payroll approved", data: { run: runItem(run, { withLines: true }) } });
});
export const paid = asyncHandler(async (req, res) => {
  const run = await markPaid(await loadRun(req.params.id), req.user, req.body);
  res.json({ success: true, message: "Marked as paid", data: { run: runItem(run, { withLines: true }) } });
});
export const removeRun = asyncHandler(async (req, res) => {
  const run = await loadRun(req.params.id);
  if (run.status !== "draft") throw ApiError.conflict("Only a draft payroll can be deleted");
  await run.deleteOne();
  res.json({ success: true, message: "Draft deleted" });
});
export const bankFile = asyncHandler(async (req, res) => {
  const run = await loadRun(req.params.id);
  if (run.status === "draft") throw ApiError.conflict("Approve the payroll before exporting the bank schedule");
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Salary-schedule_${run.period}.csv"`, "Cache-Control": "private, no-store" });
  res.send(`\ufeff${bankCsv(run)}`);
});

// ── Payslips ──────────────────────────────────────────────────────────────────
const sendPdf = (res, buffer, name) => {
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"`, "Content-Length": buffer.length, "Cache-Control": "private, no-store" });
  res.send(buffer);
};
async function payslip(res, run, staffId) {
  const line = run.lines.find((l) => sid(l.staff) === staffId);
  if (!line) throw ApiError.notFound("No payslip found");
  const settings = await SchoolSettings.getSettings();
  const pdf = await renderPayslip({ school: schoolInfo(settings), line: line.toObject(), period: run.period, status: run.status, paidAt: run.paidAt, currency: settings.currency });
  sendPdf(res, pdf, `Payslip_${safe(line.staffId)}_${run.period}`);
}

// GET /api/payroll/me/payslips — only payrolls that have been approved
export const myPayslips = asyncHandler(async (req, res) => {
  const staff = await Staff.findOne({ user: req.user._id });
  if (!staff) return res.json({ success: true, data: { payslips: [] } });
  const runs = await PayrollRun.find({ status: { $in: ["approved", "paid"] }, "lines.staff": staff._id }).sort({ period: -1 }).limit(36);
  const payslips = runs.map((r) => {
    const l = r.lines.find((x) => sid(x.staff) === sid(staff));
    return { period: r.period, status: r.status, paidAt: r.paidAt || null, gross: l.gross, deductions: l.deductions, net: l.net };
  });
  res.json({ success: true, data: { payslips } });
});
export const myPayslipPdf = asyncHandler(async (req, res) => {
  const staff = await Staff.findOne({ user: req.user._id });
  const run = /^\d{4}-\d{2}$/.test(req.params.period) ? await PayrollRun.findOne({ period: req.params.period, status: { $in: ["approved", "paid"] } }) : null;
  if (!staff || !run) throw ApiError.notFound("No payslip found");
  await payslip(res, run, sid(staff));
});
export const payslipPdf = asyncHandler(async (req, res) => {
  const run = await loadRun(req.params.id);
  await payslip(res, run, req.params.staffId);
});

export { compensationFor };
