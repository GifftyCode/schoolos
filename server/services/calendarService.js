import CalendarEvent from "../models/CalendarEvent.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ROLES } from "../utils/roles.js";
import { dayKey } from "../utils/timetable.js";

const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const DAY_MS = 86_400_000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

export const isLeader = (user) => LEADERS.includes(user.role);

/** The classes a user belongs to or looks after (drives class-targeted events). */
export async function classIdsFor(user) {
  if (user.role === ROLES.STUDENT) {
    const s = await Student.findOne({ user: user._id }).select("class");
    return s?.class ? [s.class] : [];
  }
  if (user.role === ROLES.PARENT) {
    return (await Student.find({ "guardians.parent": user._id }).distinct("class")).filter(Boolean);
  }
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: user._id });
    if (!staff) return [];
    return Class.find({ $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }] }).distinct("_id");
  }
  return [];
}

/** Mongo filter limiting events to what this user's role and classes may see (leaders: everything). */
export async function audienceFilter(user) {
  if (isLeader(user)) return {};
  const classIds = await classIdsFor(user);
  return {
    $and: [
      { $or: [{ audienceRoles: { $size: 0 } }, { audienceRoles: user.role }] },
      { $or: [{ classes: { $size: 0 } }, { classes: { $in: classIds } }] },
    ],
  };
}

export function toItem(e) {
  return {
    _id: e._id,
    title: e.title,
    description: e.description || "",
    type: e.type,
    location: e.location || "",
    startDate: iso(e.startDate),
    endDate: iso(e.endDate),
    allDay: e.allDay,
    startTime: e.startTime || null,
    endTime: e.endTime || null,
    audienceRoles: e.audienceRoles ?? [],
    classes: (e.classes ?? []).map(String),
    derived: false,
    managedBy: e.source?.kind ?? null,
  };
}

/** Term start/end markers, derived from Settings (never stored, so they can't drift). */
export function termMarkers(settings, from, to) {
  const out = [];
  for (const year of settings.academicYears) {
    for (const term of year.terms) {
      for (const [edge, date] of [["begins", term.startDate], ["ends", term.endDate]]) {
        const d = dayKey(date);
        if (d < from || d > to) continue;
        out.push({
          _id: `term-${edge}-${term._id}`,
          title: `${term.name} ${edge} (${year.label})`,
          description: "",
          type: "term",
          location: "",
          startDate: iso(d),
          endDate: iso(d),
          allDay: true,
          startTime: null,
          endTime: null,
          audienceRoles: [],
          classes: [],
          derived: true,
          managedBy: null,
        });
      }
    }
  }
  return out;
}

const byStart = (a, b) =>
  a.startDate.localeCompare(b.startDate) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.title.localeCompare(b.title);

/** All events (stored + term markers) a user may see between two dates inclusive. */
export async function visibleEvents(user, fromInput, toInput) {
  const from = dayKey(fromInput);
  const to = dayKey(toInput);
  const [filter, settings] = await Promise.all([audienceFilter(user), SchoolSettings.getSettings()]);
  const stored = await CalendarEvent.find({ startDate: { $lte: to }, endDate: { $gte: from }, ...filter });
  return [...stored.map(toItem), ...termMarkers(settings, from, to)].sort(byStart);
}

/** The next few events, for dashboards. Ongoing multi-day events count. */
export async function upcomingFor(user, { days = 30, limit = 5, now = new Date() } = {}) {
  const today = dayKey(now);
  const items = await visibleEvents(user, today, new Date(today.getTime() + days * DAY_MS));
  return items.filter((e) => e.type !== "term").slice(0, limit);
}

/** Whole-school closure days in a range (holidays aimed at everyone), keyed by yyyy-mm-dd. */
export async function closureDays(from, to) {
  const events = await CalendarEvent.find({
    type: "holiday",
    audienceRoles: { $size: 0 },
    classes: { $size: 0 },
    startDate: { $lte: dayKey(to) },
    endDate: { $gte: dayKey(from) },
  });
  const map = new Map();
  for (const e of events) {
    for (let t = Math.max(dayKey(e.startDate).getTime(), dayKey(from).getTime()); t <= Math.min(dayKey(e.endDate).getTime(), dayKey(to).getTime()); t += DAY_MS) {
      map.set(iso(new Date(t)), e.title);
    }
  }
  return map;
}
