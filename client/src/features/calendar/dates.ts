import { tNow } from "@/lib/i18n";
import type { CalendarEvent } from "@/types/calendar";
import { getRegion, displayLocale } from "@/lib/region";

const pad = (n: number) => String(n).padStart(2, "0");
export const toISO = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Today's calendar date in the visitor's locale (yyyy-mm-dd). */
export const todayISO = () => new Date().toLocaleDateString("en-CA");

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/** The 6 weeks (42 days, Monday-first) shown for a month, as yyyy-mm-dd strings. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Mon = 0
  const start = toISO(year, month, 1);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i - lead));
}

export const monthLabel = (year: number, month: number) =>
  new Intl.DateTimeFormat(displayLocale(), { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month, 1)));

export const eventOnDay = (e: CalendarEvent, iso: string) => e.startDate <= iso && e.endDate >= iso;

export function timeLabel(e: CalendarEvent): string {
  if (e.allDay || !e.startTime) return tNow("All day");
  return e.endTime ? `${e.startTime}–${e.endTime}` : e.startTime;
}

export function rangeLabel(e: CalendarEvent, fmt: (iso: string) => string): string {
  return e.startDate === e.endDate ? fmt(e.startDate) : `${fmt(e.startDate)} – ${fmt(e.endDate)}`;
}
