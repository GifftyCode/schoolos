// Minimal, standards-compliant iCalendar (RFC 5545) writer for the school
// calendar feed, so parents can subscribe from Google/Apple/Outlook calendars.

const CRLF = "\r\n";

/** Escape TEXT values: backslash, semicolon, comma and newlines. */
export function escapeText(value = "") {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets (continuation lines start with one space). */
export function foldLine(line) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts = [];
  let start = 0;
  let limit = 75;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    // Never split in the middle of a multi-byte UTF-8 character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1;
    parts.push(bytes.subarray(start, end).toString("utf8"));
    start = end;
    limit = 74; // the leading space counts toward the 75
  }
  return parts.join(`${CRLF} `);
}

const pad = (n) => String(n).padStart(2, "0");

/** 20261031 (for all-day DTSTART/DTEND VALUE=DATE). */
export function icsDate(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** 20261031T073000Z */
export function icsDateTimeUtc(date) {
  const d = new Date(date);
  return `${icsDate(d)}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** UTC offset of an IANA zone at an instant, in minutes (Africa/Lagos is +60, no DST). */
export function zoneOffsetMinutes(timeZone, at) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value; // "GMT+01:00" | "GMT"
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(part ?? "");
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

/** Wall-clock `HH:mm` on a calendar date in `timeZone` → the UTC instant. */
export function zonedToUtc(dateMidnightUtc, hhmm, timeZone) {
  const [h, m] = hhmm.split(":").map(Number);
  const naive = new Date(dateMidnightUtc);
  naive.setUTCHours(h, m, 0, 0);
  return new Date(naive.getTime() - zoneOffsetMinutes(timeZone, naive) * 60_000);
}

/**
 * @param {{ uid: string, title: string, description?: string, location?: string, category?: string,
 *           startDate: Date, endDate: Date, allDay: boolean, startTime?: string, endTime?: string }[]} events
 */
export function buildCalendar({ name, events, timeZone, now = new Date() }) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//School Platform//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    `X-WR-TIMEZONE:${timeZone}`,
  ];

  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${icsDateTimeUtc(now)}`);
    if (e.allDay || !e.startTime) {
      // All-day: DTEND is exclusive, so a one-day event ends the next day.
      const endExclusive = new Date(new Date(e.endDate).getTime() + 86_400_000);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(e.startDate)}`, `DTEND;VALUE=DATE:${icsDate(endExclusive)}`);
    } else {
      const start = zonedToUtc(e.startDate, e.startTime, timeZone);
      const end = zonedToUtc(e.endDate, e.endTime || e.startTime, timeZone);
      lines.push(`DTSTART:${icsDateTimeUtc(start)}`, `DTEND:${icsDateTimeUtc(end)}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    if (e.category) lines.push(`CATEGORIES:${escapeText(e.category)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}
