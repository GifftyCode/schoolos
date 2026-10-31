import { env } from "../config/env.js";
import { normalizeDate } from "./normalizeDate.js";

/** Today as the school experiences it (Africa/Lagos by default), as the midnight-UTC date key records use. */
export function schoolToday(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: env.DEFAULT_TIMEZONE }).format(now);
  return normalizeDate(ymd);
}
