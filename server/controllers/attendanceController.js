import { emit } from "../utils/domainEvents.js";
import Attendance from "../models/Attendance.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { normalizeDate } from "../utils/normalizeDate.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { isClassTeacherOf, assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";
import { splitConflicts } from "../utils/attendanceConflicts.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

async function assertCanMarkClass(user, classId) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    // Class-teacher-only, deliberately: this is a whole-class DAILY register,
    // not a per-subject-period one. A teacher who only takes one subject
    // period in this class has no business marking or viewing its register —
    // that belongs to the class/form teacher. See utils/studentAccess.js.
    const allowed = await isClassTeacherOf(user, classId);
    if (!allowed) throw ApiError.forbidden("You are not the class teacher for this class");
    return;
  }
  throw ApiError.forbidden();
}

// "Attendance rate" = (present + late) / total marked days, as a percentage.
// Late still means they showed up, just not on time — absent/excused don't
// count toward the rate. Documented assumption; easy to change in one place
// if the school wants excused absences treated differently.
function buildSummary(records) {
  return buildAttendanceSummary(records);
}

// POST /api/attendance — bulk mark/update a class's attendance for one date
export const markAttendance = asyncHandler(async (req, res) => {
  const { classId, date, entries } = req.body;
  await assertCanMarkClass(req.user, classId);

  const classExists = await Class.exists({ _id: classId });
  if (!classExists) throw ApiError.notFound("Class not found");

  const day = normalizeDate(date);

  // Guard against marking a student who isn't actually in this class
  // (e.g. stale frontend state after a roster change).
  const studentIds = entries.map((e) => e.studentId);
  const validCount = await Student.countDocuments({ _id: { $in: studentIds }, class: classId });
  if (validCount !== studentIds.length) {
    throw ApiError.badRequest("One or more students are not currently in this class — refresh and try again");
  }

  const before = await Attendance.find({ student: { $in: studentIds }, date: day }).select("student status");
  const previous = Object.fromEntries(before.map((r) => [String(r.student), r.status]));

  // A register saved later (e.g. taken with no signal) mustn't silently undo what someone else recorded in the meantime.
  const { apply, conflicts } = splitConflicts(entries, previous);
  if (apply.length === 0) return res.json({ success: true, message: "Nothing saved: these marks were changed by someone else", data: { date: day, entries: [], saved: 0, conflicts } });

  const ops = apply.map((e) => ({
    updateOne: {
      filter: { student: e.studentId, date: day },
      update: {
        $set: { class: classId, status: e.status, remarks: e.remarks || "", markedBy: req.user._id },
      },
      upsert: true,
    },
  }));
  await Attendance.bulkWrite(ops);
  await emit("attendance.marked", { classId, day, entries: apply.map((e) => ({ studentId: e.studentId, status: e.status })), previous });

  const saved = await Attendance.find({ class: classId, date: day });
  res.json({ success: true, message: conflicts.length ? `Saved, except ${conflicts.length} changed by someone else` : "Attendance saved", data: { date: day, entries: saved, saved: apply.length, conflicts } });
});

// GET /api/attendance?classId=&date= — roster merged with any existing marks,
// for the marking screen
export const getAttendanceSheet = asyncHandler(async (req, res) => {
  const { classId, date } = req.query;
  if (!classId || !date) throw ApiError.badRequest("classId and date are required");
  await assertCanMarkClass(req.user, classId);

  const day = normalizeDate(date);

  const [students, records] = await Promise.all([
    Student.find({ class: classId, status: "active" }).populate("user", "firstName lastName").sort({ "user.lastName": 1 }),
    Attendance.find({ class: classId, date: day }),
  ]);

  const byStudent = new Map(records.map((r) => [r.student.toString(), r]));
  const sheet = students.map((s) => {
    const record = byStudent.get(s._id.toString());
    return {
      studentId: s._id,
      studentCode: s.studentId,
      name: `${s.user.firstName} ${s.user.lastName}`,
      status: record?.status || null,
      remarks: record?.remarks || "",
    };
  });

  res.json({ success: true, data: { date: day, sheet } });
});

// GET /api/attendance/student/:studentId?from=&to= — one student's history + summary.
// Ownership enforced by assertCanViewStudent (admin/principal/VP: any student;
// teacher: only their classes; parent: only their children; student: only themselves).
export const getStudentAttendance = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);

  const { from, to } = req.query;
  const filter = { student: student._id };
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = normalizeDate(from);
    if (to) filter.date.$lte = normalizeDate(to);
  } else {
    // Default window: last 30 days, so the view is never empty-by-accident.
    const toDate = normalizeDate(new Date());
    const fromDate = new Date(toDate);
    fromDate.setUTCDate(fromDate.getUTCDate() - 30);
    filter.date = { $gte: fromDate, $lte: toDate };
  }

  const records = await Attendance.find(filter).sort({ date: -1 });

  res.json({
    success: true,
    data: {
      student: { id: student._id, name: `${student.user.firstName} ${student.user.lastName}`, studentId: student.studentId },
      summary: buildSummary(records),
      records,
    },
  });
});

// GET /api/attendance/me?from=&to= — the logged-in student's own attendance
export const getMyAttendance = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ user: req.user._id });
  if (!student) throw ApiError.notFound("No student profile is linked to this account");
  req.params.studentId = student._id.toString();
  return getStudentAttendance(req, res);
});

// GET /api/attendance/class/:classId/summary?from=&to= — per-student totals for a class
export const getClassAttendanceSummary = asyncHandler(async (req, res) => {
  await assertCanMarkClass(req.user, req.params.classId);

  const { from, to } = req.query;
  const filter = { class: req.params.classId };
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = normalizeDate(from);
    if (to) filter.date.$lte = normalizeDate(to);
  }

  const [students, records] = await Promise.all([
    Student.find({ class: req.params.classId, status: "active" }).populate("user", "firstName lastName"),
    Attendance.find(filter),
  ]);

  const byStudent = new Map();
  records.forEach((r) => {
    const key = r.student.toString();
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key).push(r);
  });

  const summary = students.map((s) => ({
    studentId: s._id,
    studentCode: s.studentId,
    name: `${s.user.firstName} ${s.user.lastName}`,
    ...buildSummary(byStudent.get(s._id.toString()) || []),
  }));

  res.json({ success: true, data: { summary } });
});
