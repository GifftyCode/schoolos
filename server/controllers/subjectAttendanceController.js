import SubjectAttendance from "../models/SubjectAttendance.js";
import Attendance from "../models/Attendance.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { normalizeDate } from "../utils/normalizeDate.js";
import { isSubjectTeacherOf, assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

async function assertCanMarkSubject(user, classId, subjectId) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const allowed = await isSubjectTeacherOf(user, classId, subjectId);
    if (!allowed) throw ApiError.forbidden("You are not assigned to teach this subject in this class");
    return;
  }
  throw ApiError.forbidden();
}

function buildSummary(records) {
  const total = records.length;
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  records.forEach((r) => {
    counts[r.status] = (counts[r.status] || 0) + 1;
  });
  const rate = total > 0 ? Math.round(((counts.present + counts.late) / total) * 1000) / 10 : null;
  return { total, ...counts, rate };
}

// POST /api/attendance/subject — bulk mark a class's attendance for ONE subject on one date
export const markSubjectAttendance = asyncHandler(async (req, res) => {
  const { classId, subjectId, date, entries } = req.body;
  await assertCanMarkSubject(req.user, classId, subjectId);

  const [classDoc, subjectExists] = await Promise.all([
    Class.findById(classId),
    Subject.exists({ _id: subjectId }),
  ]);
  if (!classDoc) throw ApiError.notFound("Class not found");
  if (!subjectExists) throw ApiError.notFound("Subject not found");
  if (!classDoc.subjects.some((s) => s.subject.equals(subjectId))) {
    throw ApiError.badRequest("This subject is not assigned to this class");
  }

  const day = normalizeDate(date);

  const studentIds = entries.map((e) => e.studentId);
  const validCount = await Student.countDocuments({ _id: { $in: studentIds }, class: classId });
  if (validCount !== studentIds.length) {
    throw ApiError.badRequest("One or more students are not currently in this class — refresh and try again");
  }

  const ops = entries.map((e) => ({
    updateOne: {
      filter: { student: e.studentId, subject: subjectId, date: day },
      update: {
        $set: { class: classId, status: e.status, remarks: e.remarks || "", markedBy: req.user._id },
      },
      upsert: true,
    },
  }));
  await SubjectAttendance.bulkWrite(ops);

  const saved = await SubjectAttendance.find({ class: classId, subject: subjectId, date: day });
  res.json({ success: true, message: "Subject attendance saved", data: { date: day, entries: saved } });
});

// GET /api/attendance/subject?classId=&subjectId=&date= — roster merged with existing marks
export const getSubjectAttendanceSheet = asyncHandler(async (req, res) => {
  const { classId, subjectId, date } = req.query;
  if (!classId || !subjectId || !date) throw ApiError.badRequest("classId, subjectId and date are required");
  await assertCanMarkSubject(req.user, classId, subjectId);

  const day = normalizeDate(date);

  const [students, records] = await Promise.all([
    Student.find({ class: classId, status: "active" }).populate("user", "firstName lastName").sort({ "user.lastName": 1 }),
    SubjectAttendance.find({ class: classId, subject: subjectId, date: day }),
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

// GET /api/attendance/subject/student/:studentId?from=&to=
// Returns subject-level records + a per-subject breakdown + "discrepancies":
// days the student was present/late on the DAILY register but marked absent
// in one or more subjects that same day — the actual "dodging class" signal.
export const getStudentSubjectAttendance = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);

  const { from, to } = req.query;
  const dateFilter = {};
  if (from || to) {
    if (from) dateFilter.$gte = normalizeDate(from);
    if (to) dateFilter.$lte = normalizeDate(to);
  } else {
    const toDate = normalizeDate(new Date());
    const fromDate = new Date(toDate);
    fromDate.setUTCDate(fromDate.getUTCDate() - 30);
    dateFilter.$gte = fromDate;
    dateFilter.$lte = toDate;
  }

  const [subjectRecords, dailyRecords] = await Promise.all([
    SubjectAttendance.find({ student: student._id, date: dateFilter })
      .populate("subject", "name code")
      .sort({ date: -1 }),
    Attendance.find({ student: student._id, date: dateFilter }),
  ]);

  // Per-subject breakdown (e.g. "Mathematics: 18/20 present, 90%")
  const bySubject = new Map();
  subjectRecords.forEach((r) => {
    const key = r.subject._id.toString();
    if (!bySubject.has(key)) bySubject.set(key, { subjectId: r.subject._id, name: r.subject.name, code: r.subject.code, records: [] });
    bySubject.get(key).records.push(r);
  });
  const subjectBreakdown = Array.from(bySubject.values()).map((s) => ({
    subjectId: s.subjectId,
    name: s.name,
    code: s.code,
    ...buildSummary(s.records),
  }));

  // Discrepancies: daily register said present/late, but at least one
  // subject that day was marked absent.
  const dailyByDate = new Map(dailyRecords.map((r) => [r.date.toISOString().slice(0, 10), r]));
  const subjectsByDate = new Map();
  subjectRecords.forEach((r) => {
    const key = r.date.toISOString().slice(0, 10);
    if (!subjectsByDate.has(key)) subjectsByDate.set(key, []);
    subjectsByDate.get(key).push(r);
  });

  const discrepancies = [];
  for (const [dateKey, daily] of dailyByDate.entries()) {
    if (daily.status !== "present" && daily.status !== "late") continue;
    const subjectsThatDay = subjectsByDate.get(dateKey) || [];
    const missed = subjectsThatDay.filter((r) => r.status === "absent");
    if (missed.length > 0) {
      discrepancies.push({
        date: daily.date,
        dailyStatus: daily.status,
        missedSubjects: missed.map((r) => ({ subjectId: r.subject._id, name: r.subject.name, code: r.subject.code })),
      });
    }
  }
  discrepancies.sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json({
    success: true,
    data: {
      student: { id: student._id, name: `${student.user.firstName} ${student.user.lastName}`, studentId: student.studentId },
      summary: buildSummary(subjectRecords),
      subjectBreakdown,
      records: subjectRecords,
      discrepancies,
    },
  });
});

// GET /api/attendance/subject/me?from=&to=
export const getMySubjectAttendance = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ user: req.user._id });
  if (!student) throw ApiError.notFound("No student profile is linked to this account");
  req.params.studentId = student._id.toString();
  return getStudentSubjectAttendance(req, res);
});
