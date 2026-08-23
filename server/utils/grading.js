// Never hardcode grading logic (spec §19/§49) — always resolve against
// SchoolSettings.gradingBands, configured per school on the Settings page.
export function getGradeForPercentage(percentage, gradingBands) {
  if (percentage === null || percentage === undefined || !gradingBands?.length) return null;
  const band = gradingBands.find((b) => percentage >= b.minScore && percentage <= b.maxScore);
  return band ? { grade: band.grade, remark: band.remark || null } : null;
}
