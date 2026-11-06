import { emit } from "../utils/domainEvents.js";
import SubjectAttendance from "../models/SubjectAttendance.js";
import Attendance from "../models/Attendance.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { normalizeDate } from "../utils/normalizeDate.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { isSubjectTeacherOf, assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";
import { splitConflicts } from "../utils/attendanceConflicts.js";
import Staff from "../models/Staff.js";
import SchoolSettings from "../models/SchoolSettings.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Substitution from "../models/Substitution.js";
import { schoolToday } from "../utils/schoolDate.js";
import { findTermForDate, isoWeekday } from "../utils/timetable.js";
import { closureDays } from "../services/calendarService.js";
import { buildWeek } from "../services/timetableService.js";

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

/**
 * Confirms the lesson really is on the timetable for that date and returns who
 * is teaching it that day: the substitute if cover is arranged, else the
 * teacher of record. Period marks are only ever accepted for real lessons.
 */
async function resolveLesson({ classId, subjectId, slotId, day }) {
  if (day > schoolToday()) throw ApiError.badRequest("You can't take attendance for a lesson that hasn't happened yet");
  const dow = isoWeekday(day);
  if (dow > 5) throw ApiError.badRequest("There are no lessons at weekends");

  const settings = await SchoolSettings.getSettings();
  const hit = findTermForDate(settings, day);
  if (!hit) throw ApiError.badRequest("No school term is in session on that date");
  const closed = (await closureDays(day, day)).get(day.toISOString().slice(0, 10));
  if (closed) throw ApiError.badRequest(`The school is closed that day (${closed})`);

  const entry = await TimetableEntry.findOne({ termId: hit.term._id, class: classId, subject: subjectId, slot: slotId, dayOfWeek: dow });
  if (!entry) throw ApiError.badRequest("That lesson isn't on the timetable for this date");

  const [cover, cls] = await Promise.all([
    Substitution.findOne({ entry: entry._id, date: day }),
    Class.findById(classId).select("subjects"),
  ]);
  const base = cls?.subjects.find((s) => String(s.subject) === String(subjectId))?.teacher ?? null;
  return { entry, teacherId: cover ? cover.substitute : base, covered: Boolean(cover) };
}

async function assertCanMarkLesson(user, lesson) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: user._id });
    if (staff && lesson.teacherId && String(staff._id) === String(lesson.teacherId)) return;
    throw ApiError.forbidden(
      lesson.covered ? "This lesson is being covered by another teacher today" : "You are not the teacher of this lesson"
    );
  }
  throw ApiError.forbidden();
}

function buildSummary(records) {
  return buildAttendanceSummary(records);
}

// POST /api/attendance/subject — bulk mark a class's attendance for ONE subject on one date
export const markSubjectAttendance = asyncHandler(async (req, res) => {
  const { classId, subjectId, slotId, date, entries } = req.body;
  const day = normalizeDate(date);
  if (slotId) {
    // Period-level: the timetable decides whether this lesson exists and who may mark it.
    await assertCanMarkLesson(req.user, await resolveLesson({ classId, subjectId, slotId, day }));
  } else {
    await assertCanMarkSubject(req.user, classId, subjectId);
  }

  const [classDoc, subjectExists] = await Promise.all([
    Class.findById(classId),
    Subject.exists({ _id: subjectId }),
  ]);
  if (!classDoc) throw ApiError.notFound("Class not found");
  if (!subjectExists) throw ApiError.notFound("Subject not found");
  if (!classDoc.subjects.some((s) => s.subject.equals(subjectId))) {
    throw ApiError.badRequest("This subject is not assigned to this class");
  }

  const studentIds = entries.map((e) => e.studentId);
  const validCount = await Student.countDocuments({ _id: { $in: studentIds }, class: classId });
  if (validCount !== studentIds.length) {
    throw ApiError.badRequest("One or more students are not currently in this class — refresh and try again");
  }

  const slot = slotId ?? null;
  const before = slot ? await SubjectAttendance.find({ student: { $in: studentIds }, subject: subjectId, date: day, slot }).select("student status") : [];
  const previous = Object.fromEntries(before.map((r) => [String(r.student), r.status]));
  const { apply, conflicts } = slot ? splitConflicts(entries, previous) : { apply: entries, conflicts: [] };
  if (apply.length === 0) return res.json({ success: true, message: "Nothing saved: these marks were changed by someone else", data: { date: day, entries: [], saved: 0, conflicts } });
  const ops = apply.map((e) => ({
    updateOne: {
      filter: { student: e.studentId, subject: subjectId, date: day, slot },
      update: {
        $set: { class: classId, status: e.status, remarks: e.remarks || "", markedBy: req.user._id },
      },
      upsert: true,
    },
  }));
  await SubjectAttendance.bulkWrite(ops);

  // A period mark supersedes an older whole-day subject mark for the same students,
  // otherwise the same lesson would be counted twice.
  if (slot) {
    await SubjectAttendance.deleteMany({ student: { $in: apply.map((e) => e.studentId) }, subject: subjectId, date: day, slot: null });
    await emit("lesson.attendance.marked", { classId, subjectId, slotId, day, previous, entries: apply.map((e) => ({ studentId: e.studentId, status: e.status })) });
  }

  const saved = await SubjectAttendance.find({ class: classId, subject: subjectId, date: day, slot });
  res.json({ success: true, message: conflicts.length ? `Saved, except ${conflicts.length} changed by someone else` : "Subject attendance saved", data: { date: day, entries: saved, saved: apply.length, conflicts } });
});

// GET /api/attendance/subject?classId=&subjectId=&date= — roster merged with existing marks
export const getSubjectAttendanceSheet = asyncHandler(async (req, res) => {
  const { classId, subjectId, date, slotId } = req.query;
  if (!classId || !subjectId || !date) throw ApiError.badRequest("classId, subjectId and date are required");
  const day = normalizeDate(date);
  if (slotId) {
    await assertCanMarkLesson(req.user, await resolveLesson({ classId, subjectId, slotId, day }));
  } else {
    await assertCanMarkSubject(req.user, classId, subjectId);
  }

  const [students, records] = await Promise.all([
    Student.find({ class: classId, status: "active" }).populate("user", "firstName lastName").sort({ "user.lastName": 1 }),
    SubjectAttendance.find({ class: classId, subject: subjectId, date: day, slot: slotId ?? null }),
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
      .populate("slot", "name startTime endTime")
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
        missedSubjects: missed.map((r) => ({
          subjectId: r.subject._id, name: r.subject.name, code: r.subject.code,
          period: r.slot?.name ?? null, startTime: r.slot?.startTime ?? null,
        })),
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

// GET /api/attendance/lessons?date=&teacherId=
// The lessons a teacher is expected to take attendance for on a date, straight
// from the timetable (cover included), with whether each has been marked yet.
export const listMyLessons = asyncHandler(async (req, res) => {
  const today = schoolToday();
  const day = req.query.date ? normalizeDate(req.query.date) : today;
  if (Number.isNaN(day.getTime())) throw ApiError.badRequest("Invalid date");

  let staffId;
  if (LEADERSHIP_ROLES.includes(req.user.role)) {
    staffId = req.query.teacherId;
    if (!staffId) throw ApiError.badRequest("Choose a teacher");
  } else {
    const staff = await Staff.findOne({ user: req.user._id });
    if (!staff) return res.json({ success: true, data: { date: day, canMark: day <= today, lessons: [] } });
    staffId = staff._id;
  }

  const dow = isoWeekday(day);
  const week = dow > 5 ? null : await buildWeek({ staffId, weekOf: day });
  const raw = week?.days.find((d) => d.dayOfWeek === dow)?.lessons ?? [];

  const marks = raw.length
    ? await SubjectAttendance.aggregate([
        { $match: { date: day, slot: { $in: raw.map((l) => l.slot._id) }, class: { $in: raw.map((l) => l.class._id) } } },
        {
          $group: {
            _id: { class: "$class", subject: "$subject", slot: "$slot" },
            total: { $sum: 1 },
            absent: { $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] } },
            late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } },
          },
        },
      ])
    : [];
  const markKey = (c, s, sl) => `${c}:${s}:${sl}`;
  const markMap = new Map(marks.map((m) => [markKey(m._id.class, m._id.subject, m._id.slot), m]));

  const lessons = raw.map((l) => {
    const m = markMap.get(markKey(l.class._id, l.subject._id, l.slot._id));
    const coveredAway = l.cover && String(l.cover.substitute?._id) !== String(staffId);
    return {
      ...l,
      coveredAway: Boolean(coveredAway), // someone else is taking it today
      marked: m ? { total: m.total, absent: m.absent, late: m.late } : null,
    };
  });

  res.json({ success: true, data: { date: day, canMark: day <= today, lessons } });
});
