import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import SubjectAttendance from "../models/SubjectAttendance.js";
import Assessment from "../models/Assessment.js";
import Application from "../models/Application.js";
import Invoice from "../models/Invoice.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { computeFinanceSummary, FINANCE_VIEW_ROLE_LIST } from "./financeSummaryController.js";
import { lessonsToday } from "../services/timetableService.js";
import { upcomingFor } from "../services/calendarService.js";
import { schoolToday } from "../utils/schoolDate.js";
import { ROLES } from "../utils/roles.js";
import { clinicHome, gateHome, libraryHome, storesHome, transportHome } from "../services/opsDashboard.js";
import { createCache } from "../utils/ttlCache.js";

// One role-aware endpoint powering the dashboard home. Each role only ever
// receives the blocks it is allowed to see — authorisation lives here, not in
// the UI deciding what to hide.

const LEADERSHIP = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const TREND_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const PIPELINE_STATUSES = [
  "submitted", "under_review", "documents_required",
  "interview_scheduled", "assessment_scheduled", "accepted", "waitlisted",
];

async function admissionsBlock() {
  const rows = await Application.aggregate([
    { $match: { status: { $in: PIPELINE_STATUSES } } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const pipeline = PIPELINE_STATUSES.map((status) => ({ status, count: byStatus[status] || 0 }));
  return { pipeline, open: pipeline.reduce((n, p) => n + p.count, 0) };
}

async function attendanceTrend(today, classFilter = {}) {
  const from = new Date(today.getTime() - (TREND_DAYS - 1) * DAY_MS);
  const rows = await Attendance.aggregate([
    { $match: { date: { $gte: from, $lte: today }, ...classFilter } },
    {
      $group: {
        _id: "$date",
        total: { $sum: 1 },
        attended: { $sum: { $cond: [{ $in: ["$status", ["present", "late"]] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  // Only days with records appear (weekends/holidays have none — an honest gap, not a fake 0%).
  return rows.map((r) => ({
    date: r._id.toISOString().slice(0, 10),
    total: r.total,
    rate: Math.round((r.attended / r.total) * 1000) / 10,
  }));
}

// Compact lesson shape for dashboard lists (the timetable page uses the full one).
function compactLessons(lessons) {
  return lessons.map((l) => ({
    entryId: l.entryId,
    start: l.slot.startTime,
    end: l.slot.endTime,
    period: l.slot.name,
    subject: l.subject.name,
    className: l.class.name,
    room: l.room?.name ?? null,
    teacher: (l.cover?.substitute ?? l.teacher)?.name ?? null,
    covered: Boolean(l.cover),
  }));
}

const leadershipCache = createCache({ ttlMs: 30_000 });
const leadershipData = (user) => leadershipCache.get(FINANCE_VIEW_ROLE_LIST.includes(user.role) ? "with-finance" : "no-finance", () => leadershipFresh(user));

async function leadershipFresh(user) {
  const today = schoolToday();
  const [students, staff, classes, byYear, trend, markedClasses, admissions, awaitingModeration] = await Promise.all([
    Student.countDocuments({ status: "active" }),
    Staff.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Class.countDocuments({ status: "active" }),
    Student.aggregate([
      { $match: { status: "active" } },
      { $group: { _id: { $ifNull: ["$yearGroup", "Unassigned"] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    attendanceTrend(today),
    Attendance.distinct("class", { date: today }),
    admissionsBlock(),
    Assessment.countDocuments({ status: "submitted" }),
  ]);
  const staffBy = Object.fromEntries(staff.map((s) => [s._id, s.count]));
  const todayPoint = trend.find((t) => t.date === today.toISOString().slice(0, 10)) || null;

  const data = {
    students: { active: students },
    staff: { active: staffBy.active || 0, onLeave: staffBy.on_leave || 0 },
    classes: { active: classes, markedToday: markedClasses.length },
    attendance: { today: todayPoint, trend },
    studentsByYearGroup: byYear.map((y) => ({ label: y._id, count: y.count })),
    admissions,
    awaitingModeration, // results submitted by teachers, waiting for approval
  };

  if (FINANCE_VIEW_ROLE_LIST.includes(user.role)) {
    const [fin, billed] = await Promise.all([
      computeFinanceSummary(),
      Invoice.aggregate([
        { $match: { status: { $ne: "cancelled" } } },
        { $group: { _id: null, billed: { $sum: "$totalAmount" }, paid: { $sum: "$amountPaid" } } },
      ]),
    ]);
    const b = billed[0] || { billed: 0, paid: 0 };
    data.finance = {
      currency: fin.currency,
      revenueThisTerm: fin.revenueThisTerm,
      outstanding: fin.outstandingFees,
      overdueInvoices: fin.invoiceCounts.overdue,
      collectionRate: b.billed > 0 ? Math.round((b.paid / b.billed) * 1000) / 10 : null,
    };
  }
  return data;
}

const accountantCache = createCache({ ttlMs: 30_000 });
const accountantData = () => accountantCache.get("accountant", accountantFresh);

async function accountantFresh() {
  const fin = await computeFinanceSummary();
  const billed = await Invoice.aggregate([
    { $match: { status: { $ne: "cancelled" } } },
    { $group: { _id: null, billed: { $sum: "$totalAmount" }, paid: { $sum: "$amountPaid" } } },
  ]);
  const b = billed[0] || { billed: 0, paid: 0 };
  return {
    finance: {
      currency: fin.currency,
      revenueThisTerm: fin.revenueThisTerm,
      totalRevenue: fin.totalRevenue,
      outstanding: fin.outstandingFees,
      overdueInvoices: fin.invoiceCounts.overdue,
      invoiceCounts: fin.invoiceCounts,
      collectionRate: b.billed > 0 ? Math.round((b.paid / b.billed) * 1000) / 10 : null,
    },
    recentPayments: fin.recentPayments.slice(0, 5).map((p) => ({
      _id: p._id,
      receiptNumber: p.receiptNumber,
      amount: p.amount,
      paidAt: p.paidAt,
      student: p.student?.user ? `${p.student.user.firstName} ${p.student.user.lastName}` : null,
    })),
  };
}

async function hrData() {
  const [byStatus, byDept] = await Promise.all([
    Staff.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Staff.aggregate([
      { $match: { status: { $ne: "inactive" } } },
      { $group: { _id: { $ifNull: ["$department", "Unassigned"] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
  ]);
  const s = Object.fromEntries(byStatus.map((x) => [x._id, x.count]));
  return {
    staff: { active: s.active || 0, onLeave: s.on_leave || 0, inactive: s.inactive || 0 },
    staffByDepartment: byDept.map((d) => ({ label: d._id, count: d.count })),
  };
}

async function teacherData(user) {
  const staff = await Staff.findOne({ user: user._id });
  if (!staff) return { teacher: null };
  const today = schoolToday();
  const mine = await Class.find({
    status: "active",
    $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }],
  }).select("name classTeacher");
  const classIds = mine.map((c) => c._id);
  const registerClasses = mine.filter((c) => c.classTeacher?.equals(staff._id));

  const [studentCount, markedIds, myAssignments] = await Promise.all([
    Student.countDocuments({ class: { $in: classIds }, status: "active" }),
    Attendance.distinct("class", { date: today, class: { $in: registerClasses.map((c) => c._id) } }),
    Assignment.find({ teacher: staff._id }).select("_id dueDate"),
  ]);
  const assignmentIds = myAssignments.map((a) => a._id);
  const toGrade = assignmentIds.length
    ? await Submission.countDocuments({ assignment: { $in: assignmentIds }, gradedAt: null })
    : 0;
  const now = Date.now();
  const dueSoon = myAssignments.filter((a) => a.dueDate > now && a.dueDate < now + 7 * DAY_MS).length;
  const marked = new Set(markedIds.map(String));
  const lessons = compactLessons(await lessonsToday({ staffId: staff._id }));

  return {
    teacher: {
      lessonsToday: lessons,
      classes: mine.length,
      students: studentCount,
      submissionsToGrade: toGrade,
      assignmentsDueSoon: dueSoon,
      registers: registerClasses.map((c) => ({
        classId: c._id,
        name: c.name,
        markedToday: marked.has(String(c._id)),
      })),
    },
  };
}

async function childSnapshot(student) {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const weekAgo = new Date(Date.now() - 7 * DAY_MS);
  const [records, invoices, assignments, absentLessons, presentDays] = await Promise.all([
    Attendance.find({ student: student._id, date: { $gte: since } }).select("status"),
    Invoice.find({ student: student._id, status: { $ne: "cancelled" } }).select("totalAmount amountPaid dueDate"),
    student.class
      ? Assignment.find({ class: student.class, dueDate: { $gte: new Date(), $lte: new Date(Date.now() + 14 * DAY_MS) } })
          .select("_id title dueDate")
          .sort({ dueDate: 1 })
      : [],
    SubjectAttendance.find({ student: student._id, status: "absent", date: { $gte: weekAgo } })
      .populate("subject", "name")
      .populate("slot", "name startTime")
      .sort({ date: -1 })
      .limit(30),
    Attendance.find({ student: student._id, status: { $in: ["present", "late"] }, date: { $gte: weekAgo } }).select("date"),
  ]);
  // Lessons missed while the student WAS in school that day: the "skipped a class" signal.
  const inSchool = new Set(presentDays.map((d) => d.date.toISOString().slice(0, 10)));
  const missedLessons = absentLessons
    .filter((r) => inSchool.has(r.date.toISOString().slice(0, 10)))
    .slice(0, 5)
    .map((r) => ({
      date: r.date.toISOString().slice(0, 10),
      subject: r.subject.name,
      period: r.slot?.name ?? null,
      startTime: r.slot?.startTime ?? null,
    }));
  const submitted = assignments.length
    ? new Set(
        (await Submission.find({ student: student._id, assignment: { $in: assignments.map((a) => a._id) } })
          .select("assignment")).map((s) => String(s.assignment))
      )
    : new Set();
  const upcoming = assignments.filter((a) => !submitted.has(String(a._id)));
  const lessons = student.class ? compactLessons(await lessonsToday({ classId: student.class._id || student.class })) : [];
  const outstanding = invoices.reduce((n, i) => n + Math.max(i.totalAmount - i.amountPaid, 0), 0);

  return {
    attendance: buildAttendanceSummary(records),
    lessonsToday: lessons,
    missedLessons,
    outstandingFees: Math.round(outstanding * 100) / 100,
    upcomingAssignments: upcoming.slice(0, 5).map((a) => ({ _id: a._id, title: a.title, dueDate: a.dueDate })),
  };
}

async function parentData(user) {
  const kids = await Student.find({ "guardians.parent": user._id, status: { $in: ["active"] } })
    .populate("user", "firstName lastName")
    .populate("class", "name");
  const children = await Promise.all(
    kids.map(async (k) => ({
      _id: k._id,
      name: `${k.user.firstName} ${k.user.lastName}`,
      studentId: k.studentId,
      className: k.class?.name || k.yearGroup || null,
      ...(await childSnapshot(k)),
    }))
  );
  const settings = await SchoolSettings.getSettings();
  return { currency: settings.currency, children };
}

async function studentData(user) {
  const student = await Student.findOne({ user: user._id }).populate("class", "name");
  if (!student) return { student: null };
  return {
    student: {
      name: `${user.firstName} ${user.lastName}`,
      className: student.class?.name || student.yearGroup || null,
      ...(await childSnapshot(student)),
    },
  };
}

// GET /api/dashboard
export const getDashboard = asyncHandler(async (req, res) => {
  const { role } = req.user;
  let kind = "generic";
  let data = {};

  if (LEADERSHIP.includes(role)) {
    kind = "leadership";
    data = await leadershipData(req.user);
  } else if (role === ROLES.ACCOUNTANT) {
    kind = "accountant";
    data = await accountantData();
  } else if (role === ROLES.LIBRARIAN) {
    kind = "library";
    data = { library: await libraryHome() };
  } else if (role === ROLES.NURSE) {
    kind = "clinic";
    data = { clinic: await clinicHome() };
  } else if (role === ROLES.STOREKEEPER) {
    kind = "stores";
    data = { stores: await storesHome() };
  } else if (role === ROLES.GATE_OFFICER) {
    kind = "gate";
    data = { gate: await gateHome() };
  } else if (role === ROLES.TRANSPORT_MANAGER) {
    kind = "transport";
    data = { transport: await transportHome() };
  } else if (role === ROLES.ADMISSIONS_OFFICER) {
    kind = "admissions";
    data = { admissions: await admissionsBlock() };
  } else if (role === ROLES.HR_MANAGER) {
    kind = "hr";
    data = await hrData();
  } else if (role === ROLES.TEACHER || role === ROLES.FORM_TUTOR) {
    kind = "teacher";
    data = await teacherData(req.user);
  } else if (role === ROLES.PARENT) {
    kind = "parent";
    data = await parentData(req.user);
  } else if (role === ROLES.STUDENT) {
    kind = "student";
    data = await studentData(req.user);
  }

  const upcomingEvents = await upcomingFor(req.user);
  res.json({ success: true, data: { kind, generatedAt: new Date().toISOString(), upcomingEvents, ...data } });
});
