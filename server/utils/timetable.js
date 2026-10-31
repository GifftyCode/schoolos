// Pure scheduling helpers (no database) so the rules are easy to test.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SCHOOL_DAYS = [1, 2, 3, 4, 5]; // Monday–Friday (ISO numbering)

export function isValidTime(t) {
  return typeof t === "string" && TIME_RE.test(t);
}

export function toMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** True when [aStart,aEnd) and [bStart,bEnd) share any time. Touching ends do not overlap. */
export function timesOverlap(a, b) {
  return toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}

/** Midnight-UTC date for a "YYYY-MM-DD" string or Date (the key attendance records use). */
export function dayKey(input) {
  const d = new Date(input);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** ISO weekday (1 = Monday … 7 = Sunday) for a midnight-UTC date. */
export function isoWeekday(date) {
  const d = new Date(date).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Monday (midnight UTC) of the week containing `date`. */
export function mondayOf(date) {
  const d = dayKey(date);
  return new Date(d.getTime() - (isoWeekday(d) - 1) * DAY_MS);
}

/** The Monday–Friday dates of the week containing `date`. */
export function weekDates(date) {
  const monday = mondayOf(date);
  return SCHOOL_DAYS.map((dow) => ({ dayOfWeek: dow, date: new Date(monday.getTime() + (dow - 1) * DAY_MS) }));
}

/** The term of `settings` that contains `date`, with its academic year; null in holidays. */
export function findTermForDate(settings, date) {
  const t = new Date(date).getTime();
  for (const year of settings.academicYears) {
    for (const term of year.terms) {
      if (t >= dayKey(term.startDate).getTime() && t <= dayKey(term.endDate).getTime() + DAY_MS - 1) {
        return { year, term };
      }
    }
  }
  return null;
}

export function findTermById(settings, termId) {
  for (const year of settings.academicYears) {
    const term = year.terms.id(termId);
    if (term) return { year, term };
  }
  return null;
}

/** The term to show by default: the one in session, else the last term of the current year. */
export function getCurrentTerm(settings, now = new Date()) {
  const inSession = findTermForDate(settings, now);
  if (inSession) return inSession;
  const year = settings.academicYears.find((y) => y.isCurrent);
  const term = year?.terms?.[year.terms.length - 1];
  return year && term ? { year, term } : null;
}
