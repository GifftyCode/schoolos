import Application from "../models/Application.js";
import Attendance from "../models/Attendance.js";
import Class from "../models/Class.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";

// Spreadsheets of the lists a school actually runs on. Each report says who may download it and which filters it takes;
// the screen is built from this list, and the server re-checks both on every download.
const DAY = 86_400_000;
const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const MAX_ROWS = 50_000;

const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const person = (u) => (u ? `${u.firstName} ${u.lastName}` : "");
const money = (n) => Math.round((n ?? 0) * 100) / 100;

function range(f, defaultDays = 30) {
  const today = schoolToday();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(f.to) ? new Date(`${f.to}T00:00:00Z`) : today;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(f.from) ? new Date(`${f.from}T00:00:00Z`) : new Date(to.getTime() - (defaultDays - 1) * DAY);
  if (from > to) throw ApiError.badRequest("The start date is after the end date.");
  if ((to - from) / DAY > 800) throw ApiError.badRequest("Choose a range of about two years or less.");
  return { from, to, toEnd: new Date(to.getTime() + DAY - 1) };
}
const dateFilters = [{ key: "from", label: "From", type: "date" }, { key: "to", label: "To", type: "date" }];

export const REPORTS = [
  {
    id: "students", title: "Student register", description: "Every student with year group, class, boarding status and their main guardian's contact details.",
    roles: [...LEADERS, ROLES.ADMISSIONS_OFFICER],
    filters: [
      { key: "status", label: "Status", type: "select", default: "active", options: [["active", "Current students"], ["", "Everyone"], ["graduated", "Graduated"], ["withdrawn", "Withdrawn"], ["inactive", "Inactive"]] },
      { key: "yearGroup", label: "Year group", type: "text", placeholder: "e.g. Year 7" },
    ],
    async build(f) {
      const q = {};
      if (f.status !== "") q.status = ["active", "graduated", "withdrawn", "inactive"].includes(f.status) ? f.status : "active";
      if (f.yearGroup) q.yearGroup = String(f.yearGroup).slice(0, 40);
      const rows = await Student.find(q).sort({ yearGroup: 1 }).limit(MAX_ROWS).populate("user", "firstName lastName").populate("class", "name").populate("guardians.parent", "firstName lastName email phone");
      const body = rows.map((s) => {
        const g = s.guardians.find((x) => x.isPrimary)?.parent ?? s.guardians[0]?.parent;
        return [s.studentId, person(s.user), s.gender, iso(s.dateOfBirth), s.yearGroup ?? "", s.class?.name ?? "", s.boardingStatus, s.status, iso(s.admissionDate), person(g), g?.email ?? "", g?.phone ?? ""];
      });
      body.sort((a, b) => String(a[4]).localeCompare(String(b[4]), "en", { numeric: true }) || String(a[1]).localeCompare(String(b[1])));
      return { head: ["Student ID", "Name", "Gender", "Date of birth", "Year group", "Class", "Day or boarding", "Status", "Admitted", "Main guardian", "Guardian email", "Guardian phone"], body };
    },
  },
  {
    id: "arrears", title: "Fee arrears", description: "Every unpaid or part-paid invoice with the balance, how late it is, and who to call.",
    roles: [...LEADERS, ROLES.ACCOUNTANT],
    filters: [
      { key: "overdueOnly", label: "Show", type: "select", default: "", options: [["", "All unpaid invoices"], ["1", "Past due date only"]] },
      { key: "minBalance", label: "Balance at least (₦)", type: "text", placeholder: "e.g. 50000" },
    ],
    async build(f) {
      const q = { status: { $in: ["unpaid", "partially_paid", "overdue"] } };
      if (f.overdueOnly === "1") q.dueDate = { $lt: new Date() };
      const rows = await Invoice.find(q).sort({ dueDate: 1 }).limit(MAX_ROWS).populate({ path: "student", select: "studentId yearGroup user guardians", populate: [{ path: "user", select: "firstName lastName" }, { path: "guardians.parent", select: "firstName lastName email phone" }] });
      const min = Number(f.minBalance) || 0;
      const now = Date.now();
      const body = rows.map((i) => {
        const bal = money(i.totalAmount - i.amountPaid);
        const g = i.student?.guardians?.find((x) => x.isPrimary)?.parent ?? i.student?.guardians?.[0]?.parent;
        return [i.invoiceNumber, i.student?.studentId ?? "", person(i.student?.user), i.student?.yearGroup ?? "", `${i.academicYearLabel} ${i.termLabel}`, money(i.totalAmount), money(i.amountPaid), bal, iso(i.dueDate), Math.max(Math.floor((now - new Date(i.dueDate)) / DAY), 0), person(g), g?.email ?? "", g?.phone ?? ""];
      }).filter((r) => r[7] >= min).sort((a, b) => b[7] - a[7]);
      return { head: ["Invoice", "Student ID", "Student", "Year group", "Term", "Billed", "Paid", "Balance", "Due date", "Days late", "Main guardian", "Guardian email", "Guardian phone"], body };
    },
  },
  {
    id: "payments", title: "Payments received", description: "Every payment in a date range, by method, with receipt numbers and any refunds.",
    roles: [...LEADERS, ROLES.ACCOUNTANT], filters: dateFilters,
    async build(f) {
      const { from, toEnd } = range(f);
      const rows = await Payment.find({ paidAt: { $gte: from, $lte: toEnd } }).sort({ paidAt: 1 }).limit(MAX_ROWS)
        .populate({ path: "student", select: "studentId user", populate: { path: "user", select: "firstName lastName" } }).populate("invoice", "invoiceNumber").populate("recordedBy", "firstName lastName");
      return {
        head: ["Receipt", "Date", "Student ID", "Student", "Invoice", "Amount", "Refunded", "Method", "Reference", "Recorded by"],
        body: rows.map((p) => [p.receiptNumber, iso(p.paidAt), p.student?.studentId ?? "", person(p.student?.user), p.invoice?.invoiceNumber ?? "", money(p.amount), money(p.refundedAmount), p.method.replace("_", " "), p.reference ?? "", person(p.recordedBy)]),
      };
    },
  },
  {
    id: "attendance", title: "Attendance by class", description: "Present, late, absent and excused counts and the attendance rate for each class over a date range.",
    roles: LEADERS, filters: dateFilters,
    async build(f) {
      const { from, to } = range(f);
      const agg = await Attendance.aggregate([{ $match: { date: { $gte: from, $lte: to } } }, { $group: { _id: { c: "$class", s: "$status" }, n: { $sum: 1 } } }]);
      const names = new Map((await Class.find({ _id: { $in: [...new Set(agg.map((a) => String(a._id.c)))] } }).select("name yearGroup")).map((c) => [String(c._id), c]));
      const by = new Map();
      for (const a of agg) { const k = String(a._id.c); const row = by.get(k) ?? { present: 0, late: 0, absent: 0, excused: 0 }; row[a._id.s] = a.n; by.set(k, row); }
      const body = [...by.entries()].map(([id, r]) => {
        const total = r.present + r.late + r.absent + r.excused;
        const c = names.get(id);
        return [c?.name ?? "(removed class)", c?.yearGroup ?? "", total, r.present, r.late, r.absent, r.excused, total ? Math.round(((r.present + r.late) / total) * 1000) / 10 : ""];
      }).sort((a, b) => String(a[1]).localeCompare(String(b[1]), "en", { numeric: true }) || String(a[0]).localeCompare(String(b[0])));
      return { head: ["Class", "Year group", "Marks recorded", "Present", "Late", "Absent", "Excused", "Attendance rate %"], body };
    },
  },
  {
    id: "staff", title: "Staff directory", description: "Every member of staff with role, department, job title, employment type and contact details.",
    roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.HR_MANAGER],
    filters: [{ key: "status", label: "Status", type: "select", default: "active", options: [["active", "Current staff"], ["", "Everyone"], ["on_leave", "On leave"], ["inactive", "Former staff"]] }],
    async build(f) {
      const q = f.status === "" ? {} : { status: ["active", "on_leave", "inactive"].includes(f.status) ? f.status : "active" };
      const rows = await Staff.find(q).sort({ staffId: 1 }).limit(MAX_ROWS).populate("user", "firstName lastName email phone role");
      return {
        head: ["Staff ID", "Name", "Role", "Department", "Job title", "Employment type", "Status", "Email", "Phone", "Joined"],
        body: rows.map((s) => [s.staffId, person(s.user), (s.user?.role ?? "").replace(/_/g, " "), s.department ?? "", s.jobTitle ?? "", (s.employmentType ?? "").replace("_", " "), s.status, s.user?.email ?? "", s.user?.phone ?? "", iso(s.dateJoined)]),
      };
    },
  },
  {
    id: "admissions", title: "Admissions applications", description: "Every application submitted in a date range with its current stage, for follow-up and reporting.",
    roles: [...LEADERS, ROLES.ADMISSIONS_OFFICER], filters: dateFilters,
    async build(f) {
      const { from, toEnd } = range(f, 90);
      const rows = await Application.find({ submittedAt: { $gte: from, $lte: toEnd } }).sort({ submittedAt: 1 }).limit(MAX_ROWS).populate("applicant", "firstName lastName email phone");
      return {
        head: ["Submitted", "Child", "Gender", "Date of birth", "Applying for", "Day or boarding", "Stage", "Parent", "Parent email", "Parent phone"],
        body: rows.map((a) => [iso(a.submittedAt), `${a.studentFirstName} ${a.studentLastName}`, a.gender, iso(a.dateOfBirth), a.yearGroupApplyingFor, a.boardingPreference, a.status.replace(/_/g, " "), person(a.applicant), a.applicant?.email ?? "", a.applicant?.phone ?? ""]),
      };
    },
  },
];

export const reportsFor = (user) => REPORTS.filter((r) => r.roles.includes(user.role));
export const findReport = (id) => REPORTS.find((r) => r.id === id);
