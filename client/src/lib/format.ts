const LOCALE = "en-NG";

export function formatCurrency(amount: number, currency = "NGN", opts: { compact?: boolean } = {}): string {
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency,
    notation: opts.compact ? "compact" : "standard",
    maximumFractionDigits: opts.compact ? 1 : 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat(LOCALE).format(n);
}

export function formatPercent(n: number | null | undefined, digits = 1): string {
  return n === null || n === undefined ? "—" : `${n.toFixed(digits).replace(/\.0$/, "")}%`;
}

export function formatDate(iso: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", ...opts }).format(new Date(iso));
}

const SCHOOL_TZ = "Africa/Lagos";

/** "26 Oct 2026" — day-month-year, as Nigerians read dates (never 10/26/2026). */
export function formatDay(iso: string | Date): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: SCHOOL_TZ, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

/** "26 Oct 2026, 14:30" in school time. */
export function formatDateTime(iso: string | Date): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: SCHOOL_TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}

export function formatLongToday(): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
