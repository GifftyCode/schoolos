// Attendance is a once-per-day mark. Always normalize to midnight UTC before
// storing/querying so "2026-08-14" and "2026-08-14T10:32:00.000Z" (or any
// other time on that date) resolve to the same document.
export function normalizeDate(input) {
  const d = new Date(input);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
