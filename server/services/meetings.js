import mongoose from "mongoose";
import MeetingSession from "../models/MeetingSession.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { normalizeDate } from "../utils/normalizeDate.js";
import { schoolToday } from "../utils/schoolDate.js";
import { tt, localeFor } from "../utils/messages.js";
import { notifySafe } from "./notifications.js";
import { teachersOfStudent } from "./messaging.js";

export const MAX_SLOTS = 48;
export const HOSTS = [ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const LEADERS = [ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const sid = (x) => String(x?._id ?? x);
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Cut a block of time into equal slots. A last slot that wouldn't fit is dropped. */
export function buildSlots(startTime, endTime, slotMinutes) {
  const slots = [];
  for (let m = mins(startTime); m + slotMinutes <= mins(endTime); m += slotMinutes) slots.push({ start: hhmm(m), end: hhmm(m + slotMinutes), booking: null });
  return slots;
}

const dayText = (d) => (lang) => new Intl.DateTimeFormat(localeFor(lang), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(d));
const person = (u) => (u ? `${u.firstName} ${u.lastName}` : "");

export async function createSession(user, body) {
  const date = normalizeDate(body.date);
  if (date < schoolToday()) throw ApiError.badRequest("Choose today or a later date");
  const slots = buildSlots(body.startTime, body.endTime, body.slotMinutes);
  if (slots.length === 0) throw ApiError.badRequest("That time block is too short for even one meeting");
  if (slots.length > MAX_SLOTS) throw ApiError.badRequest(`That makes ${slots.length} meetings. Keep it to ${MAX_SLOTS} or fewer per session.`);
  const clash = await MeetingSession.findOne({
    teacher: user._id, date, status: "open",
    startTime: { $lt: body.endTime }, endTime: { $gt: body.startTime },
  });
  if (clash) throw ApiError.conflict("You already have a session at that time on that day");
  return MeetingSession.create({
    teacher: user._id, title: body.title || undefined, date, startTime: body.startTime, endTime: body.endTime, slotMinutes: body.slotMinutes,
    mode: body.mode, location: body.location || undefined, onlineLink: body.mode === "online" ? body.onlineLink : undefined, slots,
  });
}

const slotView = (s, { mine = null, host = false, users = new Map(), students = new Map() } = {}) => {
  const b = s.booking;
  const booked = Boolean(b);
  return {
    start: s.start, end: s.end, booked,
    // Parents only learn whether a slot is free, or that it is theirs. The teacher sees who booked it.
    ...(host && b ? { parent: person(users.get(sid(b.parent))), student: students.get(sid(b.student)) ?? "", note: b.note || "" } : {}),
    ...(mine && b && mine.has(sid(b.student)) && b ? { mine: true, student: students.get(sid(b.student)) ?? "", note: b.note || "" } : {}),
  };
};

const sessionView = (m, teacher, extra) => ({
  _id: m._id, title: m.title, date: iso(m.date), startTime: m.startTime, endTime: m.endTime, slotMinutes: m.slotMinutes,
  mode: m.mode, location: m.location || "", onlineLink: m.onlineLink || "", status: m.status,
  teacher: teacher ? { id: sid(teacher), name: person(teacher) } : undefined,
  slots: m.slots.map((s) => slotView(s, extra)),
  booked: m.slots.filter((s) => s.booking).length, total: m.slots.length,
});

/** The signed-in host's own sessions (leaders can ask for everyone's). */
export async function sessionsForHost(user, { all = false, from = schoolToday() } = {}) {
  const filter = { date: { $gte: from }, ...(all && LEADERS.includes(user.role) ? {} : { teacher: user._id }) };
  const rows = await MeetingSession.find(filter).sort({ date: 1, startTime: 1 }).limit(200);
  const parentIds = rows.flatMap((m) => m.slots.filter((s) => s.booking).map((s) => s.booking.parent));
  const studentIds = rows.flatMap((m) => m.slots.filter((s) => s.booking).map((s) => s.booking.student));
  const teacherIds = rows.map((m) => m.teacher);
  const [parents, studentDocs, teachers] = await Promise.all([
    User.find({ _id: { $in: parentIds } }).select("firstName lastName"),
    Student.find({ _id: { $in: studentIds } }).populate("user", "firstName lastName"),
    User.find({ _id: { $in: teacherIds } }).select("firstName lastName"),
  ]);
  const users = new Map(parents.map((p) => [sid(p), p]));
  const students = new Map(studentDocs.map((s) => [sid(s), person(s.user)]));
  const tById = new Map(teachers.map((t) => [sid(t), t]));
  return rows.map((m) => sessionView(m, tById.get(sid(m.teacher)), { host: true, users, students }));
}

/** What a parent can book for each child, plus what they've already booked. */
export async function availableFor(parent, from = schoolToday()) {
  const kids = await Student.find({ "guardians.parent": parent._id, status: "active" }).populate("user", "firstName lastName").populate("class", "name");
  const perChild = await Promise.all(kids.map(async (k) => ({ kid: k, teachers: await teachersOfStudent(k) })));
  const teacherIds = [...new Set(perChild.flatMap((c) => c.teachers.map((t) => t.userId)))];
  const rows = teacherIds.length
    ? await MeetingSession.find({ teacher: { $in: teacherIds }, status: "open", date: { $gte: from } }).sort({ date: 1, startTime: 1 }).limit(300)
    : [];
  const teachers = await User.find({ _id: { $in: teacherIds } }).select("firstName lastName");
  const tById = new Map(teachers.map((t) => [sid(t), t]));
  const studentName = new Map(kids.map((k) => [sid(k), person(k.user)]));

  const children = perChild.map(({ kid, teachers: ts }) => {
    const mine = new Set([sid(kid)]);
    const ids = new Set(ts.map((t) => t.userId));
    return {
      student: { id: sid(kid), name: person(kid.user), className: kid.class?.name ?? "" },
      sessions: rows.filter((m) => ids.has(sid(m.teacher))).map((m) => {
        const view = sessionView(m, tById.get(sid(m.teacher)), { mine, students: studentName });
        // The online link is only for parents who have booked this session (it would otherwise be a public link).
        const booked = view.slots.some((x) => x.mine);
        return { ...view, onlineLink: booked ? view.onlineLink : "", teacherLabel: ts.find((t) => t.userId === sid(m.teacher))?.label ?? "" };
      }),
    };
  });
  return children;
}

/** Book one slot, atomically: two parents tapping the same slot can't both get it, and one child can't be booked twice in a session. */
export async function book(parent, sessionId, { studentId, start, note }) {
  if (!mongoose.isValidObjectId(sessionId) || !mongoose.isValidObjectId(studentId)) throw ApiError.notFound("Session not found");
  const [session, student] = await Promise.all([
    MeetingSession.findById(sessionId),
    Student.findOne({ _id: studentId, "guardians.parent": parent._id, status: "active" }).populate("user", "firstName lastName"),
  ]);
  if (!session || session.status !== "open") throw ApiError.notFound("That session is no longer open");
  if (!student) throw ApiError.forbidden("You can only book meetings for your own children");
  if (session.date < schoolToday()) throw ApiError.badRequest("That session has already taken place");
  const teachers = await teachersOfStudent(student);
  if (!teachers.some((t) => t.userId === sid(session.teacher))) throw ApiError.forbidden("This teacher doesn't teach that child");

  const res = await MeetingSession.updateOne(
    { _id: session._id, status: "open", slots: { $elemMatch: { start, booking: null } }, "slots.booking.student": { $ne: student._id } },
    { $set: { "slots.$[s].booking": { parent: parent._id, student: student._id, note: note || undefined, bookedAt: new Date() } } },
    { arrayFilters: [{ "s.start": start, "s.booking": null }] }
  );
  if (res.modifiedCount === 0) {
    const fresh = await MeetingSession.findById(session._id);
    if (fresh?.slots.some((s) => s.booking && sid(s.booking.student) === sid(student))) throw ApiError.conflict("This child already has a meeting in this session");
    if (!fresh?.slots.some((s) => s.start === start)) throw ApiError.badRequest("That time isn't part of this session");
    throw ApiError.conflict("Someone just took that time. Please choose another.");
  }
  await notifySafe({
    users: [session.teacher], category: "meetings",
    title: tt("{parent} booked a meeting", { parent: person(parent) }),
    body: tt("{parent} booked {day} at {time} to talk about {student}.", { parent: person(parent), day: dayText(session.date), time: start, student: person(student.user) }),
    link: "/dashboard/meetings", dedupeKey: `meeting-booked:${session._id}:${start}:${student._id}`,
  });
  return MeetingSession.findById(session._id);
}

/** Free a slot. The parent who booked it, the teacher, or a leader may do this; the other side is told. */
export async function unbook(user, sessionId, { start, reason }) {
  const session = mongoose.isValidObjectId(sessionId) ? await MeetingSession.findById(sessionId) : null;
  const slot = session?.slots.find((s) => s.start === start);
  if (!session || !slot) throw ApiError.notFound("Meeting not found");
  if (!slot.booking) throw ApiError.badRequest("Nobody has booked that time");
  const isHost = sid(session.teacher) === sid(user) || LEADERS.includes(user.role);
  const isBooker = sid(slot.booking.parent) === sid(user);
  if (!isHost && !isBooker) throw ApiError.forbidden();
  const booking = slot.booking;
  const res = await MeetingSession.updateOne(
    { _id: session._id, slots: { $elemMatch: { start, "booking.student": booking.student } } },
    { $set: { "slots.$[s].booking": null } },
    { arrayFilters: [{ "s.start": start }] }
  );
  if (res.modifiedCount === 0) return session;
  const student = await Student.findById(booking.student).populate("user", "firstName lastName");
  await notifySafe({
    users: [isBooker ? session.teacher : booking.parent], category: "meetings",
    title: tt("A meeting was cancelled"),
    body: tt("The meeting {day} at {time} about {student} was cancelled by {who}.{reason}", { day: dayText(session.date), time: start, student: person(student?.user), who: person(user), reason: reason ? ` ${reason}` : "" }),
    link: "/dashboard/meetings", dedupeKey: `meeting-unbooked:${session._id}:${start}:${Date.now()}`,
  });
  return MeetingSession.findById(session._id);
}

/** Cancel a whole session and tell every parent who had booked. */
export async function cancelSession(user, sessionId) {
  const session = mongoose.isValidObjectId(sessionId) ? await MeetingSession.findById(sessionId) : null;
  if (!session) throw ApiError.notFound("Session not found");
  if (sid(session.teacher) !== sid(user) && !LEADERS.includes(user.role)) throw ApiError.forbidden();
  if (session.status === "cancelled") return session;
  session.status = "cancelled";
  await session.save();
  const booked = session.slots.filter((s) => s.booking);
  const students = await Student.find({ _id: { $in: booked.map((s) => s.booking.student) } }).populate("user", "firstName lastName");
  const byId = new Map(students.map((s) => [sid(s), person(s.user)]));
  for (const s of booked) {
    await notifySafe({
      users: [s.booking.parent], category: "meetings",
      title: tt("A meeting was cancelled"),
      body: tt("The meeting session {day} was cancelled, so your {time} meeting about {student} will not go ahead. Please book another time.", { day: dayText(session.date), time: s.start, student: byId.get(sid(s.booking.student)) ?? "" }),
      link: "/dashboard/meetings", dedupeKey: `meeting-session-cancelled:${session._id}:${s.start}`,
    });
  }
  return session;
}
