import ExamSitting from "../models/ExamSitting.js";
import Assessment from "../models/Assessment.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/roles.js";
import { dayKey, isoWeekday, timesOverlap } from "../utils/timetable.js";
import { closureDays } from "../services/calendarService.js";
import { removeSittingEvent, syncSittingEvent } from "../services/examCalendar.js";

const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const staffName = (s) => (s?.user ? `${s.user.firstName} ${s.user.lastName}` : "A staff member");

const populateSitting = (q) =>
  q
    .populate({ path: "assessment", select: "name type maxScore status subject class termLabel academicYearLabel", populate: [{ path: "subject", select: "name code" }, { path: "class", select: "name yearGroup" }] })
    .populate({ path: "room", select: "name" })
    .populate({ path: "invigilators", select: "user", populate: { path: "user", select: "firstName lastName" } });

function toItem(s, { showStaff, myStaffId }) {
  return {
    _id: s._id,
    date: iso(s.date),
    startTime: s.startTime,
    endTime: s.endTime,
    notes: s.notes || "",
    assessment: { _id: s.assessment._id, name: s.assessment.name, type: s.assessment.type, maxScore: s.assessment.maxScore, status: s.assessment.status },
    class: { _id: s.assessment.class._id, name: s.assessment.class.name },
    subject: { _id: s.assessment.subject._id, name: s.assessment.subject.name },
    termId: s.termId,
    room: s.room ? { _id: s.room._id, name: s.room.name } : null,
    // Families see when and where; who invigilates is for staff.
    invigilators: showStaff ? s.invigilators.map((i) => ({ _id: i._id, name: staffName(i) })) : undefined,
    invigilating: myStaffId ? s.invigilators.some((i) => String(i._id) === String(myStaffId)) : false,
  };
}

// GET /api/exams/sittings?termId=&classId=&from=&to=
export const listSittings = asyncHandler(async (req, res) => {
  const { termId, classId, from, to } = req.query;
  const filter = {};
  if (termId) filter.termId = termId;
  if (classId) filter.class = classId;
  if (from || to) filter.date = { ...(from && { $gte: dayKey(from) }), ...(to && { $lte: dayKey(to) }) };

  const { user } = req;
  let myStaffId = null;
  const showStaff = !(user.role === ROLES.STUDENT || user.role === ROLES.PARENT);

  if (user.role === ROLES.STUDENT) {
    const s = await Student.findOne({ user: user._id });
    filter.class = s?.class ?? null;
  } else if (user.role === ROLES.PARENT) {
    const ids = (await Student.find({ "guardians.parent": user._id }).distinct("class")).filter(Boolean);
    filter.class = classId && ids.some((i) => String(i) === classId) ? classId : { $in: ids };
  } else if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: user._id });
    myStaffId = staff?._id ?? null;
    if (!staff) return res.json({ success: true, data: { sittings: [] } });
    const classIds = await Class.find({ $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }] }).distinct("_id");
    filter.$and = [{ $or: [{ class: { $in: classIds } }, { invigilators: staff._id }] }];
  } else if (!LEADERS.includes(user.role)) {
    throw ApiError.forbidden();
  }

  const sittings = await populateSitting(ExamSitting.find(filter).sort({ date: 1, startTime: 1 }));
  res.json({ success: true, data: { sittings: sittings.map((s) => toItem(s, { showStaff, myStaffId })) } });
});

/** Throws 409 naming exactly what the proposed sitting collides with. */
async function assertNoClash({ date, startTime, endTime, classId, roomId, invigilatorIds, excludeId }) {
  const sameDay = await populateSitting(ExamSitting.find({ date, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }));
  const overlapping = sameDay.filter((s) => timesOverlap({ startTime, endTime }, s));
  const label = (s) => `${s.assessment.subject.name} (${s.assessment.class.name}, ${s.startTime}–${s.endTime})`;

  const cls = overlapping.find((s) => String(s.class) === String(classId));
  if (cls) throw ApiError.conflict(`${cls.assessment.class.name} already sits ${label(cls)} at that time`);

  if (roomId) {
    const r = overlapping.find((s) => s.room && String(s.room._id) === String(roomId));
    if (r) throw ApiError.conflict(`${r.room.name} is already booked for ${label(r)}`);
  }
  for (const id of invigilatorIds) {
    const busy = overlapping.find((s) => s.invigilators.some((i) => String(i._id) === String(id)));
    if (busy) {
      const who = busy.invigilators.find((i) => String(i._id) === String(id));
      throw ApiError.conflict(`${staffName(who)} is already invigilating ${label(busy)}`);
    }
  }
}

async function validateTarget({ assessment, date, roomId, invigilatorIds }) {
  if (!["exam", "test"].includes(assessment.type)) throw ApiError.badRequest("Only exams and tests can be scheduled. Coursework and quizzes aren't sat in a room.");

  const settings = await SchoolSettings.getSettings();
  const term = settings.academicYears.id(assessment.academicYearId)?.terms.id(assessment.termId);
  if (!term) throw ApiError.badRequest("This assessment's term no longer exists");
  if (date < dayKey(term.startDate) || date > dayKey(term.endDate)) {
    throw ApiError.badRequest(`That date is outside ${assessment.termLabel} (${iso(term.startDate)} to ${iso(term.endDate)})`);
  }
  if (isoWeekday(date) === 7) throw ApiError.badRequest("Exams can't be scheduled on a Sunday");
  const closed = (await closureDays(date, date)).get(iso(date));
  if (closed) throw ApiError.badRequest(`The school is closed that day (${closed})`);

  if (roomId) {
    const room = await Room.findById(roomId);
    if (!room || room.status !== "active") throw ApiError.badRequest("That room doesn't exist or is archived");
  }
  if (invigilatorIds.length) {
    const staff = await Staff.countDocuments({ _id: { $in: invigilatorIds }, status: "active" });
    if (staff !== new Set(invigilatorIds).size) throw ApiError.badRequest("One of the invigilators isn't an active staff member");
  }
}

const loadAssessment = (id) =>
  Assessment.findById(id).populate("subject", "name code").populate("class", "name yearGroup");

// POST /api/exams/sittings
export const createSitting = asyncHandler(async (req, res) => {
  const { assessmentId, startTime, endTime, roomId, invigilatorIds, notes } = req.body;
  const date = dayKey(req.body.date);
  const assessment = await loadAssessment(assessmentId);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  if (await ExamSitting.exists({ assessment: assessment._id })) throw ApiError.conflict("This exam already has a sitting. Edit that one instead.");

  await validateTarget({ assessment, date, roomId, invigilatorIds });
  await assertNoClash({ date, startTime, endTime, classId: assessment.class._id, roomId, invigilatorIds });

  const sitting = await ExamSitting.create({
    assessment: assessment._id, class: assessment.class._id, termId: assessment.termId,
    date, startTime, endTime, room: roomId || null, invigilators: invigilatorIds, notes, createdBy: req.user._id,
  });
  await syncSittingEvent(sitting, assessment);
  const full = await populateSitting(ExamSitting.findById(sitting._id));
  res.status(201).json({ success: true, message: "Exam scheduled", data: { sitting: toItem(full, { showStaff: true }) } });
});

// PATCH /api/exams/sittings/:id
export const updateSitting = asyncHandler(async (req, res) => {
  const sitting = await ExamSitting.findById(req.params.id);
  if (!sitting) throw ApiError.notFound("Sitting not found");
  const assessment = await loadAssessment(sitting.assessment);

  const next = {
    date: req.body.date ? dayKey(req.body.date) : sitting.date,
    startTime: req.body.startTime ?? sitting.startTime,
    endTime: req.body.endTime ?? sitting.endTime,
    roomId: req.body.roomId === undefined ? sitting.room : req.body.roomId,
    invigilatorIds: req.body.invigilatorIds ?? sitting.invigilators.map(String),
  };
  if (next.endTime <= next.startTime) throw ApiError.badRequest("End must be after start");

  await validateTarget({ assessment, ...next });
  await assertNoClash({ ...next, classId: sitting.class, excludeId: sitting._id });

  sitting.set({
    date: next.date, startTime: next.startTime, endTime: next.endTime,
    room: next.roomId || null, invigilators: next.invigilatorIds,
    ...(req.body.notes !== undefined && { notes: req.body.notes }),
  });
  await sitting.save();
  await syncSittingEvent(sitting, assessment);
  const full = await populateSitting(ExamSitting.findById(sitting._id));
  res.json({ success: true, message: "Exam updated", data: { sitting: toItem(full, { showStaff: true }) } });
});

// DELETE /api/exams/sittings/:id
export const deleteSitting = asyncHandler(async (req, res) => {
  const sitting = await ExamSitting.findByIdAndDelete(req.params.id);
  if (!sitting) throw ApiError.notFound("Sitting not found");
  await removeSittingEvent(sitting._id);
  res.json({ success: true, message: "Exam removed from the timetable" });
});

// GET /api/exams/free?date=&startTime=&endTime=&excludeId= — rooms and staff free for a window
export const getFree = asyncHandler(async (req, res) => {
  const { date, startTime, endTime, excludeId } = req.query;
  if (!date || !startTime || !endTime) throw ApiError.badRequest("date, startTime and endTime are required");
  const sameDay = await ExamSitting.find({ date: dayKey(date), ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
  const overlapping = sameDay.filter((s) => timesOverlap({ startTime, endTime }, s));
  const busyRooms = new Set(overlapping.map((s) => String(s.room)));
  const busyStaff = new Set(overlapping.flatMap((s) => s.invigilators.map(String)));
  const [rooms, staff] = await Promise.all([
    Room.find({ status: "active" }).sort({ name: 1 }),
    Staff.find({ status: "active" }).populate("user", "firstName lastName"),
  ]);
  res.json({
    success: true,
    data: {
      rooms: rooms.filter((r) => !busyRooms.has(String(r._id))).map((r) => ({ _id: r._id, name: r.name })),
      staff: staff.filter((s) => !busyStaff.has(String(s._id))).map((s) => ({ _id: s._id, name: staffName(s) })),
    },
  });
});
