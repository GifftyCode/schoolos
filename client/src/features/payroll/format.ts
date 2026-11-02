/** "2026-10" -> "October 2026" */
export function monthLabel(period: string): string {
  const [y, m] = period.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The previous calendar month as yyyy-mm: what you usually run payroll for. */
export function lastMonth(now = new Date()): string {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

export const STATUS_LABEL = { draft: "Draft", approved: "Approved, awaiting payment", paid: "Paid" } as const;
