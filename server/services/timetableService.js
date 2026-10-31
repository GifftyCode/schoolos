import TimeSlot from "../models/TimeSlot.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Substitution from "../models/Substitution.js";
import Class from "../models/Class.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { dayKey, findTermForDate, isoWeekday, weekDates } from "../utils/timetable.js";
import { closureDays } from "./calendarService.js";

// Shared by the timetable API and the dashboards so both always agree.

const staffName = (staff) =>
  staff?.user ? `${staff.user.firstName} ${staff.user.lastName}` : null;

const staffRef = (staff) => (staff ? { _id: staff._id, name: staffName(staff) } : null);

const STAFF_USER = { path: "user", select: "firstName lastName" };

/** The teacher of record for an entry, read from the class (single source of truth). */
export function baseTeacherOf(entry) {
  const pair = entry.class.subjects.find((s) => String(s.subject._id || s.subject) === String(entry.subject._id || entry.subject));
  return pair?.teacher ?? null;
}

const populateEntry = (q) =>
  q
    .populate({ path: "class", select: "name yearGroup subjects academicYearId", populate: { path: "subjects.teacher", select: "user", populate: STAFF_USER } })
    .populate({ path: "subject", select: "name code" })
    .populate({ path: "slot", select: "name kind startTime endTime" })
    .populate({ path: "room", select: "name type" });

export const findEntries = (filter) => populateEntry(TimetableEntry.find(filter));
export const findEntry = (id) => populateEntry(TimetableEntry.findById(id));

/** Flattens a populated entry (+ optional cover) into the shape the UI renders. */
export function toLesson(entry, date, substitution) {
  const teacher = baseTeacherOf(entry);
  return {
    entryId: entry._id,
    dayOfWeek: entry.dayOfWeek,
    date: date ? date.toISOString().slice(0, 10) : undefined,
    slot: entry.slot,
    class: { _id: entry.class._id, name: entry.class.name },
    subject: entry.subject,
    teacher: staffRef(teacher),
    room: entry.room ? { _id: entry.room._id, name: entry.room.name } : null,
    cover: substitution
      ? { _id: substitution._id, substitute: staffRef(substitution.substitute), reason: substitution.reason || null }
      : null,
  };
}

/**
 * The timetable for one week, scoped to a class or a teacher, with
 * substitutions applied and holidays (days outside any term) left empty.
 */
export async function buildWeek({ classId, staffId, weekOf }) {
  const settings = await SchoolSettings.getSettings();
  const dates = weekDates(weekOf);
  const slots = await TimeSlot.find().sort({ startTime: 1 });
  // Whole-school holidays from the calendar close the day, even inside a term.
  const closures = await closureDays(dates[0].date, dates[dates.length - 1].date);

  const termByDate = new Map();
  for (const { date } of dates) {
    const hit = findTermForDate(settings, date);
    if (hit) termByDate.set(date.getTime(), { termId: hit.term._id, termName: `${hit.year.label}, ${hit.term.name}` });
  }
  const termIds = [...new Set([...termByDate.values()].map((t) => String(t.termId)))];

  let entries = [];
  if (termIds.length) {
    if (classId) {
      entries = await findEntries({ termId: { $in: termIds }, class: classId });
    } else if (staffId) {
      const classes = await Class.find({ "subjects.teacher": staffId }).select("_id subjects");
      const mine = new Set();
      for (const c of classes) for (const s of c.subjects) if (String(s.teacher) === String(staffId)) mine.add(`${c._id}:${s.subject}`);
      const candidates = await findEntries({ termId: { $in: termIds }, class: { $in: classes.map((c) => c._id) } });
      entries = candidates.filter((e) => mine.has(`${e.class._id}:${e.subject._id}`));
    }
  }

  // Cover that applies this week (for the entries shown, plus lessons this teacher covers for others).
  const weekStart = dates[0].date;
  const weekEnd = dates[dates.length - 1].date;
  const subFilter = { date: { $gte: weekStart, $lte: weekEnd } };
  const subs = await Substitution.find({
    ...subFilter,
    $or: [{ entry: { $in: entries.map((e) => e._id) } }, ...(staffId ? [{ substitute: staffId }] : [])],
  }).populate({ path: "substitute", select: "user", populate: STAFF_USER });

  if (staffId) {
    const have = new Set(entries.map((e) => String(e._id)));
    const extraIds = subs.filter((s) => String(s.substitute._id) === String(staffId) && !have.has(String(s.entry))).map((s) => s.entry);
    if (extraIds.length) entries = [...entries, ...(await findEntries({ _id: { $in: extraIds } }))];
  }
  const subKey = (entryId, date) => `${entryId}:${date.getTime()}`;
  const subMap = new Map(subs.map((s) => [subKey(s.entry, dayKey(s.date)), s]));

  const days = dates.map(({ dayOfWeek, date }) => {
    const term = termByDate.get(date.getTime()) ?? null;
    const lessons = [];
    const closed = closures.get(date.toISOString().slice(0, 10)) ?? null;
    if (term && !closed) {
      for (const entry of entries) {
        if (entry.dayOfWeek !== dayOfWeek || String(entry.termId) !== String(term.termId)) continue;
        const sub = subMap.get(subKey(entry._id, date)) ?? null;
        const base = baseTeacherOf(entry);
        if (staffId) {
          const isMine = base && String(base._id) === String(staffId);
          const coveringMe = sub && String(sub.substitute._id) === String(staffId);
          if (!isMine && !coveringMe) continue; // someone else's lesson
        }
        lessons.push(toLesson(entry, date, sub));
      }
    }
    lessons.sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
    return {
      date: date.toISOString().slice(0, 10), dayOfWeek, termId: term?.termId ?? null, term: term?.termName ?? null, closed, lessons,
    };
  });

  return { weekOf: weekStart.toISOString().slice(0, 10), slots, days };
}

/** Today's lessons for a class or teacher (empty on weekends/holidays). */
export async function lessonsToday({ classId, staffId, now = new Date() }) {
  const today = dayKey(now);
  const dow = isoWeekday(today);
  if (dow > 5) return [];
  const week = await buildWeek({ classId, staffId, weekOf: today });
  return week.days.find((d) => d.dayOfWeek === dow)?.lessons ?? [];
}
