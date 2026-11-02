import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import Attendance from "../models/Attendance.js";
import Assessment from "../models/Assessment.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Application from "../models/Application.js";
import BoardingAllocation from "../models/BoardingAllocation.js";
import BoardingRoom from "../models/BoardingRoom.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { getCurrentTerm } from "../utils/timetable.js";
import { schoolToday } from "../utils/schoolDate.js";
import { ROLES } from "../utils/roles.js";

export const ANALYTICS_LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const ANALYTICS_FINANCE = [...ANALYTICS_LEADERS, ROLES.ACCOUNTANT];
export const RANGES = [30, 90, 180];

const DAY = 86_400_000;
const r1 = (n) => Math.round(n * 10) / 10;
const pct = (a, b) => (b > 0 ? r1((a / b) * 100) : null);

// These are heavy read-only aggregations over the whole school. Leaders open this page a few times a day, so a
// short per-key cache keeps the database calm even if many people refresh at once, with no visible staleness.
const TTL_MS = 60_000;
const cache = new Map();
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && hit.at > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now() + TTL_MS, value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}
export const clearAnalyticsCache = () => cache.clear();

async function currentTerm() {
  const settings = await SchoolSettings.getSettings();
  const found = getCurrentTerm(settings);
  return { settings, term: found?.term ?? null, year: found?.year ?? null };
}

// ── Blocks ────────────────────────────────────────────────────────────────────
async function enrolment() {
  const ninety = new Date(Date.now() - 90 * DAY);
  const [active, boarders, joined, byYear, byGender, applications, beds, occupied] = await Promise.all([
    Student.countDocuments({ status: "active" }),
    Student.countDocuments({ status: "active", boardingStatus: "boarding" }),
    Student.countDocuments({ status: "active", admissionDate: { $gte: ninety } }),
    Student.aggregate([{ $match: { status: "active" } }, { $group: { _id: { $ifNull: ["$yearGroup", "Unassigned"] }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Student.aggregate([{ $match: { status: "active" } }, { $group: { _id: "$gender", count: { $sum: 1 } } }]),
    Application.aggregate([{ $match: { status: { $in: ["submitted", "under_review", "documents_required", "interview_scheduled", "assessment_scheduled", "accepted", "waitlisted"] } } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    BoardingRoom.aggregate([{ $match: { status: "active" } }, { $group: { _id: null, beds: { $sum: "$beds" } } }]),
    BoardingAllocation.countDocuments({ status: "active" }),
  ]);
  const g = Object.fromEntries(byGender.map((x) => [x._id, x.count]));
  const bedCount = beds[0]?.beds ?? 0;
  const funnelOrder = ["submitted", "under_review", "documents_required", "interview_scheduled", "assessment_scheduled", "accepted", "waitlisted"];
  const f = Object.fromEntries(applications.map((x) => [x._id, x.count]));
  return {
    active, boarders, joinedLast90Days: joined, boardingShare: pct(boarders, active),
    byYearGroup: byYear.map((y) => ({ label: y._id, count: y.count })).sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true })),
    gender: { female: g.female ?? 0, male: g.male ?? 0 },
    admissions: funnelOrder.map((status) => ({ status, count: f[status] ?? 0 })),
    boarding: { beds: bedCount, occupied, occupancy: pct(occupied, bedCount) },
  };
}

async function attendance(days) {
  const today = schoolToday();
  const from = new Date(today.getTime() - (days - 1) * DAY);
  const [daily, byClass] = await Promise.all([
    Attendance.aggregate([
      { $match: { date: { $gte: from, $lte: today } } },
      { $group: { _id: "$date", total: { $sum: 1 }, attended: { $sum: { $cond: [{ $in: ["$status", ["present", "late"]] }, 1, 0] } }, late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } } } },
      { $sort: { _id: 1 } },
    ]),
    Attendance.aggregate([
      { $match: { date: { $gte: from, $lte: today } } },
      { $group: { _id: "$class", total: { $sum: 1 }, attended: { $sum: { $cond: [{ $in: ["$status", ["present", "late"]] }, 1, 0] } } } },
      { $lookup: { from: "classes", localField: "_id", foreignField: "_id", as: "c" } },
      { $unwind: "$c" },
      { $project: { name: "$c.name", total: 1, attended: 1 } },
    ]),
  ]);
  const total = daily.reduce((s, d) => s + d.total, 0);
  const attended = daily.reduce((s, d) => s + d.attended, 0);
  const late = daily.reduce((s, d) => s + d.late, 0);
  const classes = byClass.map((c) => ({ label: c.name, count: pct(c.attended, c.total) })).filter((c) => c.count !== null).sort((a, b) => a.count - b.count);
  return {
    days, rate: pct(attended, total), lateRate: pct(late, total), marks: total,
    trend: daily.map((d) => ({ date: d._id.toISOString().slice(0, 10), rate: r1((d.attended / d.total) * 100), total: d.total })),
    lowestClasses: classes.slice(0, 6),
  };
}

async function results(term) {
  if (!term) return { term: null, average: null, passRate: null, subjects: [], assessed: 0 };
  const rows = await Assessment.aggregate([
    { $match: { termId: term._id, status: "published" } },
    { $lookup: { from: "results", localField: "_id", foreignField: "assessment", as: "r" } },
    { $unwind: "$r" },
    { $project: { subject: 1, pct: { $multiply: [{ $divide: ["$r.score", "$maxScore"] }, 100] } } },
    { $group: { _id: "$subject", avg: { $avg: "$pct" }, n: { $sum: 1 }, passed: { $sum: { $cond: [{ $gte: ["$pct", 50] }, 1, 0] } } } },
    { $lookup: { from: "subjects", localField: "_id", foreignField: "_id", as: "s" } },
    { $unwind: "$s" },
    { $project: { name: "$s.name", avg: 1, n: 1, passed: 1 } },
    { $sort: { avg: -1 } },
  ]);
  const n = rows.reduce((s, x) => s + x.n, 0);
  return {
    term: term.name, assessed: n,
    average: n ? r1(rows.reduce((s, x) => s + x.avg * x.n, 0) / n) : null,
    passRate: pct(rows.reduce((s, x) => s + x.passed, 0), n),
    subjects: rows.map((x) => ({ label: x.name, count: r1(x.avg) })),
  };
}

async function fees(term, currency) {
  const active = { status: { $ne: "cancelled" } };
  const sixMonths = new Date(); sixMonths.setUTCMonth(sixMonths.getUTCMonth() - 5, 1); sixMonths.setUTCHours(0, 0, 0, 0);
  const [billed, overdue, monthly, byYear] = await Promise.all([
    Invoice.aggregate([{ $match: { ...active, ...(term ? { termId: term._id } : {}) } }, { $group: { _id: null, billed: { $sum: "$totalAmount" }, paid: { $sum: "$amountPaid" }, invoices: { $sum: 1 } } }]),
    Invoice.aggregate([{ $match: { status: { $in: ["unpaid", "partially_paid", "overdue"] }, dueDate: { $lt: new Date() } } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: { $subtract: ["$totalAmount", "$amountPaid"] } } } }]),
    Payment.aggregate([
      { $match: { paidAt: { $gte: sixMonths } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "Africa/Lagos" } }, total: { $sum: { $subtract: ["$amount", { $ifNull: ["$refundedAmount", 0] }] } } } },
      { $sort: { _id: 1 } },
    ]),
    Invoice.aggregate([
      { $match: { ...active, status: { $in: ["unpaid", "partially_paid", "overdue"] } } },
      { $lookup: { from: "students", localField: "student", foreignField: "_id", as: "s" } },
      { $unwind: "$s" },
      { $group: { _id: { $ifNull: ["$s.yearGroup", "Unassigned"] }, owed: { $sum: { $subtract: ["$totalAmount", "$amountPaid"] } } } },
      { $sort: { owed: -1 } }, { $limit: 8 },
    ]),
  ]);
  const b = billed[0] ?? { billed: 0, paid: 0, invoices: 0 };
  return {
    currency, term: term?.name ?? null, billed: b.billed, collected: b.paid, outstanding: Math.max(b.billed - b.paid, 0), collectionRate: pct(b.paid, b.billed),
    overdue: { count: overdue[0]?.count ?? 0, amount: overdue[0]?.amount ?? 0 },
    monthly: monthly.map((m) => ({ date: `${m._id}-01`, total: Math.round(m.total) })),
    owedByYearGroup: byYear.map((y) => ({ label: y._id, count: Math.round(y.owed) })),
  };
}

async function people() {
  const rows = await Staff.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
  const s = Object.fromEntries(rows.map((x) => [x._id, x.count]));
  return { active: s.active ?? 0, onLeave: s.on_leave ?? 0 };
}

/** The analytics a role may see. Authorisation lives here, not in the UI hiding blocks. */
export async function analyticsFor(user, days) {
  const range = RANGES.includes(days) ? days : 30;
  const leader = ANALYTICS_LEADERS.includes(user.role);
  return cached(`${leader ? "leader" : "finance"}:${range}`, async () => {
    const { settings, term } = await currentTerm();
    const out = { generatedAt: new Date().toISOString(), range, term: term ? { id: String(term._id), name: term.name } : null };
    const jobs = [];
    if (leader) {
      jobs.push(enrolment().then((v) => { out.enrolment = v; }), attendance(range).then((v) => { out.attendance = v; }), results(term).then((v) => { out.results = v; }), people().then((v) => { out.staff = v; }));
    }
    jobs.push(fees(term, settings.currency).then((v) => { out.fees = v; }));
    await Promise.all(jobs);
    return out;
  });
}
