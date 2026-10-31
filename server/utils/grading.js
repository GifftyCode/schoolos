// Never hardcode grading logic (spec §19/§49) — always resolve against
// SchoolSettings.gradingBands, configured per school on the Settings page.
//
// Bands are usually entered as whole numbers ("B: 65–74", "A: 75–100") while
// averages carry decimals (74.5). A whole-number maximum therefore covers
// everything up to the next whole number, so 74.5 is a B rather than falling
// into the gap between 74 and 75. Genuine gaps in a school's bands still
// return no grade, which surfaces the misconfiguration instead of guessing.
export function getGradeForPercentage(percentage, gradingBands) {
  if (percentage === null || percentage === undefined || !gradingBands?.length) return null;
  const band = gradingBands.find((b) => {
    const upper = Number.isInteger(b.maxScore) ? b.maxScore + 1 : b.maxScore;
    const inclusive = !Number.isInteger(b.maxScore);
    return percentage >= b.minScore && (inclusive ? percentage <= upper : percentage < upper);
  });
  return band ? { grade: band.grade, remark: band.remark || null } : null;
}
