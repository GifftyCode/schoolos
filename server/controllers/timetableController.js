import TimeSlot from "../models/TimeSlot.js";
import Room from "../models/Room.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Substitution from "../models/Substitution.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/roles.js";
import { assertCanViewStudent, isTeacherOfClass } from "../utils/studentAccess.js";
import { dayKey, findTermById, isoWeekday, timesOverlap } from "../utils/timetable.js";
import { baseTeacherOf, buildWeek, findEntries, findEntry, toLesson } from "../services/timetableService.js";

const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

const fullName = (staff) => (staff?.user ? `${staff.user.firstName} ${staff.user.lastName}` : "A teacher");
const isDup = (err) => err?.code === 11000;

async function staffName(id) {
  const staff = await Staff.findById(id).populate("user", "firstName lastName");
  return fullName(staff);
}

// ───────────────────────────── Bell schedule ─────────────────────────────

export const listSlots = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { slots: await TimeSlot.find().sort({ startTime: 1 }) } });
});

async function assertNoSlotOverlap(candidate, excludeId) {
  const others = await TimeSlot.find(excludeId ? { _id: { $ne: excludeId } } : {});
  const clash = others.find((o) => timesOverlap(candidate, o));
  if (clash) {
    throw ApiError.conflict(`That time overlaps "${clash.name}" (${clash.startTime}–${clash.endTime})`);
  }
}

export const createSlot = asyncHandler(async (req, res) => {
  await assertNoSlotOverlap(req.body);
  const slot = await TimeSlot.create(req.body);
  res.status(201).json({ success: true, message: "Period added", data: { slot } });
});

export const updateSlot = asyncHandler(async (req, res) => {
  const slot = await TimeSlot.findById(req.params.id);
  if (!slot) throw ApiError.notFound("Period not found");
  const next = { ...slot.toObject(), ...req.body };
  if (next.endTime <= next.startTime) throw ApiError.badRequest("End must be after start");
  await assertNoSlotOverlap(next, slot._id);
  if (next.kind !== "lesson" && (await TimetableEntry.exists({ slot: slot._id }))) {
    throw ApiError.conflict("Lessons are scheduled in this period, so it must stay a lesson period");
  }
  Object.assign(slot, req.body);
  await slot.save();
  res.json({ success: true, message: "Period updated", data: { slot } });
});

export const deleteSlot = asyncHandler(async (req, res) => {
  const used = await TimetableEntry.countDocuments({ slot: req.params.id });
  if (used) throw ApiError.conflict(`${used} lesson(s) use this period. Move or remove them first.`);
  const slot = await TimeSlot.findByIdAndDelete(req.params.id);
  if (!slot) throw ApiError.notFound("Period not found");
  res.json({ success: true, message: "Period removed" });
});

// ───────────────────────────────── Rooms ─────────────────────────────────

export const listRooms = asyncHandler(async (req, res) => {
  const filter = req.query.includeArchived === "true" ? {} : { status: "active" };
  res.json({ success: true, data: { rooms: await Room.find(filter).sort({ name: 1 }) } });
});

export const createRoom = asyncHandler(async (req, res) => {
  const room = await Room.create(req.body);
  res.status(201).json({ success: true, message: "Room added", data: { room } });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await Room.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!room) throw ApiError.notFound("Room not found");
  res.json({ success: true, message: "Room updated", data: { room } });
});

// ─────────────────────────────── Lessons ────────────────────────────────

/** Throws a 409 naming exactly what is already booked. `excludeId` lets a lesson be moved. */
async function assertNoClash({ termId, classId, subjectId, dayOfWeek, slotId, roomId, excludeId }) {
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};
  const where = { termId, dayOfWeek, slot: slotId, ...notSelf };
  const when = `${DAY_NAMES[dayOfWeek]} at that period`;

  const sameClass = await findEntries({ ...where, class: classId });
  if (sameClass.length) {
    throw ApiError.conflict(`${sameClass[0].class.name} already has ${sameClass[0].subject.name} on ${when}`);
  }

  if (roomId) {
    const sameRoom = await findEntries({ ...where, room: roomId });
    if (sameRoom.length) {
      throw ApiError.conflict(`${sameRoom[0].room.name} is already used by ${sameRoom[0].class.name} on ${when}`);
    }
  }

  // Teacher clash: teachers come from the class's subject assignments.
  const cls = await Class.findById(classId).select("subjects");
  const teacherId = cls?.subjects.find((s) => String(s.subject) === String(subjectId))?.teacher;
  if (teacherId) {
    const sameTime = await findEntries(where);
    const busy = sameTime.find((e) => {
      const t = baseTeacherOf(e);
      return t && String(t._id) === String(teacherId);
    });
    if (busy) {
      throw ApiError.conflict(`${await staffName(teacherId)} already teaches ${busy.class.name} (${busy.subject.name}) on ${when}`);
    }
  }
}

async function resolveLessonTarget({ classId, termId, subjectId, slotId, roomId }) {
  const settings = await SchoolSettings.getSettings();
  const hit = findTermById(settings, termId);
  if (!hit) throw ApiError.badRequest("That term doesn't exist");

  const cls = await Class.findById(classId);
  if (!cls || cls.status !== "active") throw ApiError.badRequest("That class doesn't exist or is archived");
  if (String(cls.academicYearId) !== String(hit.year._id)) {
    throw ApiError.badRequest(`${cls.name} belongs to ${cls.academicYearLabel}, not ${hit.year.label}`);
  }

  const pair = cls.subjects.find((s) => String(s.subject) === String(subjectId));
  if (!pair) throw ApiError.badRequest("That subject isn't taught in this class. Add it to the class first.");
  if (!pair.teacher) throw ApiError.badRequest("Assign a teacher to this subject in the class before scheduling it");

  const slot = await TimeSlot.findById(slotId);
  if (!slot) throw ApiError.badRequest("That period doesn't exist");
  if (slot.kind !== "lesson") throw ApiError.badRequest(`${slot.name} is not a lesson period`);

  if (roomId) {
    const room = await Room.findById(roomId);
    if (!room || room.status !== "active") throw ApiError.badRequest("That room doesn't exist or is archived");
  }
  return { year: hit.year };
}

export const listEntries = asyncHandler(async (req, res) => {
  const { termId, classId, roomId, teacherId } = req.query;
  if (!termId) throw ApiError.badRequest("termId is required");
  const filter = { termId };
  if (classId) filter.class = classId;
  if (roomId) filter.room = roomId;
  let entries = await findEntries(filter);
  if (teacherId) entries = entries.filter((e) => String(baseTeacherOf(e)?._id) === String(teacherId));
  const lessons = entries
    .map((e) => toLesson(e))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.slot.startTime.localeCompare(b.slot.startTime));
  res.json({ success: true, data: { lessons } });
});

export const createEntry = asyncHandler(async (req, res) => {
  const { classId, termId, subjectId, slotId, dayOfWeek, roomId } = req.body;
  const { year } = await resolveLessonTarget({ classId, termId, subjectId, slotId, roomId });
  await assertNoClash({ termId, classId, subjectId, dayOfWeek, slotId, roomId });

  try {
    const entry = await TimetableEntry.create({
      academicYearId: year._id, termId, class: classId, subject: subjectId,
      slot: slotId, dayOfWeek, room: roomId || null, createdBy: req.user._id,
    });
    res.status(201).json({ success: true, message: "Lesson scheduled", data: { lesson: toLesson(await findEntry(entry._id)) } });
  } catch (err) {
    if (isDup(err)) throw ApiError.conflict("Someone just booked that period. Refresh and try again.");
    throw err;
  }
});

export const updateEntry = asyncHandler(async (req, res) => {
  const entry = await TimetableEntry.findById(req.params.id);
  if (!entry) throw ApiError.notFound("Lesson not found");
  const slotId = req.body.slotId ?? entry.slot;
  const dayOfWeek = req.body.dayOfWeek ?? entry.dayOfWeek;
  const roomId = req.body.roomId === undefined ? entry.room : req.body.roomId;

  await resolveLessonTarget({
    classId: entry.class, termId: entry.termId, subjectId: entry.subject, slotId, roomId,
  });
  await assertNoClash({
    termId: entry.termId, classId: entry.class, subjectId: entry.subject,
    dayOfWeek, slotId, roomId, excludeId: entry._id,
  });

  // Cover is tied to a weekday; moving the lesson invalidates it.
  if (dayOfWeek !== entry.dayOfWeek || String(slotId) !== String(entry.slot)) {
    await Substitution.deleteMany({ entry: entry._id });
  }
  entry.slot = slotId;
  entry.dayOfWeek = dayOfWeek;
  entry.room = roomId || null;
  try {
    await entry.save();
  } catch (err) {
    if (isDup(err)) throw ApiError.conflict("Someone just booked that period. Refresh and try again.");
    throw err;
  }
  res.json({ success: true, message: "Lesson updated", data: { lesson: toLesson(await findEntry(entry._id)) } });
});

export const deleteEntry = asyncHandler(async (req, res) => {
  const entry = await TimetableEntry.findByIdAndDelete(req.params.id);
  if (!entry) throw ApiError.notFound("Lesson not found");
  await Substitution.deleteMany({ entry: entry._id });
  res.json({ success: true, message: "Lesson removed" });
});

// POST /api/timetable/entries/copy — reuse last term's timetable.
export const copyTerm = asyncHandler(async (req, res) => {
  const { fromTermId, toTermId, classId } = req.body;
  if (fromTermId === toTermId) throw ApiError.badRequest("Choose two different terms");
  const settings = await SchoolSettings.getSettings();
  const to = findTermById(settings, toTermId);
  if (!to || !findTermById(settings, fromTermId)) throw ApiError.badRequest("That term doesn't exist");

  const source = await findEntries({ termId: fromTermId, ...(classId ? { class: classId } : {}) });
  let copied = 0;
  const skipped = [];
  for (const e of source) {
    if (String(e.class.academicYearId) !== String(to.year._id)) {
      skipped.push({ class: e.class.name, reason: "Class belongs to a different academic year" });
      continue;
    }
    try {
      await resolveLessonTarget({ classId: e.class._id, termId: toTermId, subjectId: e.subject._id, slotId: e.slot._id, roomId: e.room?._id });
      await assertNoClash({
        termId: toTermId, classId: e.class._id, subjectId: e.subject._id,
        dayOfWeek: e.dayOfWeek, slotId: e.slot._id, roomId: e.room?._id,
      });
      await TimetableEntry.create({
        academicYearId: to.year._id, termId: toTermId, class: e.class._id, subject: e.subject._id,
        slot: e.slot._id, dayOfWeek: e.dayOfWeek, room: e.room?._id ?? null, createdBy: req.user._id,
      });
      copied += 1;
    } catch (err) {
      if (!(err instanceof ApiError) && !isDup(err)) throw err;
      skipped.push({ class: e.class.name, subject: e.subject.name, reason: err.message });
    }
  }
  res.json({ success: true, message: `Copied ${copied} lesson(s)`, data: { copied, skipped } });
});

// GET /api/timetable/clashes?termId= — teacher double-bookings (can appear after reassigning a teacher).
export const listClashes = asyncHandler(async (req, res) => {
  if (!req.query.termId) throw ApiError.badRequest("termId is required");
  const entries = await findEntries({ termId: req.query.termId });
  const seen = new Map();
  for (const e of entries) {
    const teacher = baseTeacherOf(e);
    if (!teacher) continue;
    const key = `${teacher._id}:${e.dayOfWeek}:${e.slot._id}`;
    seen.set(key, [...(seen.get(key) ?? []), e]);
  }
  const clashes = [...seen.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({
      teacher: fullName(baseTeacherOf(g[0])),
      day: DAY_NAMES[g[0].dayOfWeek],
      period: g[0].slot.name,
      lessons: g.map((e) => ({ entryId: e._id, class: e.class.name, subject: e.subject.name })),
    }));
  res.json({ success: true, data: { clashes } });
});

// ─────────────────────────────── Week views ───────────────────────────────

// GET /api/timetable/week?weekOf=&classId=|teacherId=|studentId=|mine=true
export const getWeek = asyncHandler(async (req, res) => {
  const { classId, teacherId, studentId, mine } = req.query;
  const weekOf = req.query.weekOf ? dayKey(req.query.weekOf) : dayKey(new Date());
  if (Number.isNaN(weekOf.getTime())) throw ApiError.badRequest("Invalid weekOf date");
  const { user } = req;
  const isLeader = LEADERS.includes(user.role);
  let scope;

  if (studentId) {
    const student = await Student.findById(studentId).populate("user", "_id").populate("guardians.parent", "_id");
    if (!student) throw ApiError.notFound("Student not found");
    await assertCanViewStudent(user, student);
    scope = { classId: student.class };
  } else if (mine === "true") {
    if (user.role === ROLES.STUDENT) {
      const student = await Student.findOne({ user: user._id });
      scope = { classId: student?.class ?? null };
    } else if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
      const staff = await Staff.findOne({ user: user._id });
      scope = { staffId: staff?._id ?? null };
    } else {
      throw ApiError.badRequest("Choose a class, teacher or student to view");
    }
  } else if (classId) {
    if (!isLeader && !(await isTeacherOfClass(user, classId))) throw ApiError.forbidden("You can only view timetables of your own classes");
    scope = { classId };
  } else if (teacherId) {
    if (!isLeader) {
      const me = await Staff.findOne({ user: user._id });
      if (!me || String(me._id) !== String(teacherId)) throw ApiError.forbidden("You can only view your own timetable");
    }
    scope = { staffId: teacherId };
  } else {
    throw ApiError.badRequest("Choose a class, teacher or student to view");
  }

  if (!scope.classId && !scope.staffId) {
    const slots = await TimeSlot.find().sort({ startTime: 1 });
    return res.json({ success: true, data: { weekOf: dayKey(weekOf).toISOString().slice(0, 10), slots, days: [] } });
  }
  res.json({ success: true, data: await buildWeek({ ...scope, weekOf }) });
});

// ───────────────────────── Cover (substitutions) ─────────────────────────

/** A teacher is busy at a slot on a date if they teach it (uncovered) or are covering it. */
async function isStaffBusy({ staffId, date, termId, dayOfWeek, slotId, ignoreEntryId }) {
  const entries = await findEntries({ termId, dayOfWeek, slot: slotId, ...(ignoreEntryId ? { _id: { $ne: ignoreEntryId } } : {}) });
  const subs = await Substitution.find({ date, entry: { $in: entries.map((e) => e._id) } });
  const subByEntry = new Map(subs.map((s) => [String(s.entry), s]));
  return entries.some((e) => {
    const sub = subByEntry.get(String(e._id));
    if (sub) return String(sub.substitute) === String(staffId); // covered: only the substitute is busy
    const t = baseTeacherOf(e);
    return t && String(t._id) === String(staffId);
  });
}

export const createSubstitution = asyncHandler(async (req, res) => {
  const { entryId, date, substituteId, reason } = req.body;
  const entry = await findEntry(entryId);
  if (!entry) throw ApiError.notFound("Lesson not found");
  const when = dayKey(date);

  if (isoWeekday(when) !== entry.dayOfWeek) {
    throw ApiError.badRequest(`That lesson is on ${DAY_NAMES[entry.dayOfWeek]}s, but ${date} is a ${DAY_NAMES[isoWeekday(when)] || "weekend day"}`);
  }
  const settings = await SchoolSettings.getSettings();
  const term = findTermById(settings, entry.termId)?.term;
  if (!term || when < dayKey(term.startDate) || when > dayKey(term.endDate)) {
    throw ApiError.badRequest("That date is outside the lesson's term");
  }

  const substitute = await Staff.findById(substituteId).populate("user", "firstName lastName");
  if (!substitute || substitute.status !== "active") throw ApiError.badRequest("That staff member isn't available for cover");
  const base = baseTeacherOf(entry);
  if (base && String(base._id) === substituteId) throw ApiError.badRequest("The substitute must be a different teacher");

  if (await isStaffBusy({ staffId: substituteId, date: when, termId: entry.termId, dayOfWeek: entry.dayOfWeek, slotId: entry.slot._id, ignoreEntryId: entry._id })) {
    throw ApiError.conflict(`${fullName(substitute)} is already teaching or covering at that period`);
  }

  try {
    const sub = await Substitution.create({ entry: entry._id, date: when, substitute: substituteId, reason, createdBy: req.user._id });
    res.status(201).json({ success: true, message: "Cover arranged", data: { substitution: sub } });
  } catch (err) {
    if (isDup(err)) throw ApiError.conflict("Cover is already arranged for that lesson on that date");
    throw err;
  }
});

export const listSubstitutions = asyncHandler(async (req, res) => {
  const from = dayKey(req.query.from || new Date());
  const to = dayKey(req.query.to || new Date(from.getTime() + 14 * 86400000));
  const subs = await Substitution.find({ date: { $gte: from, $lte: to } })
    .sort({ date: 1 })
    .populate({ path: "substitute", select: "user", populate: { path: "user", select: "firstName lastName" } });
  const entries = await findEntries({ _id: { $in: subs.map((s) => s.entry) } });
  const byId = new Map(entries.map((e) => [String(e._id), e]));
  const items = subs.flatMap((s) => {
    const entry = byId.get(String(s.entry));
    if (!entry) return [];
    const lesson = toLesson(entry, dayKey(s.date), s);
    return [{ _id: s._id, date: lesson.date, reason: s.reason || null, substitute: lesson.cover.substitute, lesson }];
  });
  res.json({ success: true, data: { substitutions: items } });
});

export const deleteSubstitution = asyncHandler(async (req, res) => {
  const sub = await Substitution.findByIdAndDelete(req.params.id);
  if (!sub) throw ApiError.notFound("Cover arrangement not found");
  res.json({ success: true, message: "Cover removed" });
});

// GET /api/timetable/free?termId=&dayOfWeek=&slotId=&date= — who/what is free then.
export const getFree = asyncHandler(async (req, res) => {
  const { termId, dayOfWeek, slotId, date } = req.query;
  if (!termId || !dayOfWeek || !slotId) throw ApiError.badRequest("termId, dayOfWeek and slotId are required");
  const dow = Number(dayOfWeek);
  const entries = await findEntries({ termId, dayOfWeek: dow, slot: slotId });
  const when = date ? dayKey(date) : null;
  const subs = when ? await Substitution.find({ date: when, entry: { $in: entries.map((e) => e._id) } }) : [];
  const subByEntry = new Map(subs.map((s) => [String(s.entry), s]));

  const busyStaff = new Set();
  const busyRooms = new Set();
  for (const e of entries) {
    const sub = subByEntry.get(String(e._id));
    const t = sub ? sub.substitute : baseTeacherOf(e)?._id;
    if (t) busyStaff.add(String(t._id || t));
    if (e.room) busyRooms.add(String(e.room._id));
  }
  const [staff, rooms] = await Promise.all([
    Staff.find({ status: "active" }).populate("user", "firstName lastName"),
    Room.find({ status: "active" }).sort({ name: 1 }),
  ]);
  res.json({
    success: true,
    data: {
      teachers: staff.filter((s) => !busyStaff.has(String(s._id))).map((s) => ({ _id: s._id, name: fullName(s) })),
      rooms: rooms.filter((r) => !busyRooms.has(String(r._id))),
    },
  });
});
