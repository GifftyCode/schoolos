import { getRegion, displayLocale } from "@/lib/region";
/** Helpers for building a payment plan: an even split, monthly dates, and the sum check. */

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PlanRow { amount: string; dueDate: string }

/** Split `total` into `count` equal parts (to the kobo); the last part takes any rounding remainder. */
export function evenSplit(total: number, count: number): number[] {
  const each = Math.floor((total / count) * 100) / 100;
  const parts = Array.from({ length: count }, () => each);
  parts[count - 1] = round2(total - each * (count - 1));
  return parts;
}

/** `first` plus n months, as yyyy-mm-dd, keeping the day of the month where it exists (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(first: string, n: number): string {
  const [y, m, d] = first.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

export function generateRows(total: number, count: number, firstDate: string, everyMonths: number): PlanRow[] {
  return evenSplit(total, count).map((amount, i) => ({ amount: String(amount), dueDate: addMonths(firstDate, i * everyMonths) }));
}

export const rowsTotal = (rows: PlanRow[]) => round2(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0));

/** The first thing wrong with a set of rows, in plain words, or null. */
export function rowsProblem(rows: PlanRow[], total: number): string | null {
  if (rows.some((r) => !(Number(r.amount) > 0))) return "Every instalment needs an amount.";
  if (rows.some((r) => !r.dueDate)) return "Every instalment needs a due date.";
  for (let i = 1; i < rows.length; i++) if (rows[i]!.dueDate <= rows[i - 1]!.dueDate) return "Each instalment must fall due after the one before it.";
  const sum = rowsTotal(rows);
  if (Math.abs(sum - total) > 0.004) return `The instalments add up to ${sum.toLocaleString(displayLocale())} but the invoice is ${total.toLocaleString("en-NG")}.`;
  return null;
}
