// "Attendance rate" = (present + late) / total marked days, as a percentage.
// Late still means they showed up, just not on time — absent/excused don't
// count toward the rate. Documented assumption; easy to change in one place.
// Shared by attendanceController, subjectAttendanceController, and
// reportCardController (a report card's attendance section reuses this
// exact calculation rather than a fourth copy of it).
export function buildAttendanceSummary(records) {
  const total = records.length;
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  records.forEach((r) => {
    counts[r.status] = (counts[r.status] || 0) + 1;
  });
  const rate = total > 0 ? Math.round(((counts.present + counts.late) / total) * 1000) / 10 : null;
  return { total, ...counts, rate };
}
