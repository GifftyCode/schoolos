import { getRegion } from "./region";

export function formatCurrency(amount: number, currency = getRegion().currency, opts: { compact?: boolean } = {}): string {
  return new Intl.NumberFormat(getRegion().locale, {
    style: "currency",
    currency,
    notation: opts.compact ? "compact" : "standard",
    maximumFractionDigits: opts.compact ? 1 : 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat(getRegion().locale).format(n);
}

export function formatPercent(n: number | null | undefined, digits = 1): string {
  return n === null || n === undefined ? "—" : `${n.toFixed(digits).replace(/\.0$/, "")}%`;
}

/** True for a usable date. One malformed value must never be able to crash a whole page. */
const valid = (d: Date) => !Number.isNaN(d.getTime());
/** `new Date(null)` is 1 January 1970, which is never what a missing value should show. */
const toDate = (v: string | Date | null | undefined) => (v === null || v === undefined || v === "" ? new Date(NaN) : new Date(v));

export function formatDate(iso: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  const d = toDate(iso);
  return valid(d) ? new Intl.DateTimeFormat(getRegion().locale, { timeZone: "UTC", ...opts }).format(d) : "";
}

/** "26 Oct 2026": written the way the school's country writes dates (day first in Nigeria, month first in the US). */
export function formatDay(iso: string | Date): string {
  const d = toDate(iso);
  return valid(d) ? new Intl.DateTimeFormat(getRegion().locale, { timeZone: getRegion().timezone, day: "numeric", month: "short", year: "numeric" }).format(d) : "";
}

/** "26 Oct 2026, 14:30" in school time. */
export function formatDateTime(iso: string | Date): string {
  const d = toDate(iso);
  return valid(d)
    ? new Intl.DateTimeFormat(getRegion().locale, {
        timeZone: getRegion().timezone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(d)
    : "";
}

export function formatLongToday(): string {
  return new Intl.DateTimeFormat(getRegion().locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
