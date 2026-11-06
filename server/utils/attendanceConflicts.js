/**
 * Splits a submitted register into the marks that can be saved and the ones that clash with a change someone else made.
 *
 * Each entry may carry `baseline`: what the sender's screen showed when they opened the register (null = no mark yet).
 * If the saved mark has since moved away from that baseline AND differs from what the sender now wants, it's a
 * conflict and is left alone. If it already equals what they want, nothing is lost, so it's simply saved (a no-op).
 * Entries without a baseline (the normal online save) always apply, as before.
 *
 * @param entries [{ studentId, status, remarks?, baseline? }]
 * @param previous { [studentId]: currentStatus }
 */
export function splitConflicts(entries, previous) {
  const apply = [], conflicts = [];
  for (const e of entries) {
    if (e.baseline === undefined) { apply.push(e); continue; }
    const current = previous[String(e.studentId)] ?? null;
    if (current !== e.baseline && current !== e.status) conflicts.push({ studentId: String(e.studentId), current, yours: e.status });
    else apply.push(e);
  }
  return { apply, conflicts };
}
