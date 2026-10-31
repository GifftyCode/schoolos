import { describe, it, expect } from "vitest";
import { buildCalendar, escapeText, foldLine, icsDate, zonedToUtc, zoneOffsetMinutes } from "../utils/ical.js";

describe("iCalendar writer", () => {
  it("escapes the characters RFC 5545 reserves", () => {
    expect(escapeText("Open day; bring ID, books\nand a pen\\")).toBe("Open day\\; bring ID\\, books\\nand a pen\\\\");
  });

  it("folds long lines at 75 octets without splitting multi-byte characters", () => {
    const line = `SUMMARY:${"ẹ".repeat(60)}`; // 3-byte characters
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => Buffer.byteLength(p) <= 75)).toBe(true);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line); // lossless
  });

  it("converts Lagos wall-clock time to UTC (UTC+1, no daylight saving)", () => {
    expect(zoneOffsetMinutes("Africa/Lagos", new Date("2026-07-01"))).toBe(60);
    expect(zonedToUtc(new Date("2026-11-02T00:00:00Z"), "08:30", "Africa/Lagos").toISOString()).toBe("2026-11-02T07:30:00.000Z");
    expect(zonedToUtc(new Date("2026-11-02T00:00:00Z"), "00:30", "Africa/Lagos").toISOString()).toBe("2026-11-01T23:30:00.000Z");
  });

  it("writes all-day events with an exclusive end date, and timed events in UTC", () => {
    const ics = buildCalendar({
      name: "Test; School",
      timeZone: "Africa/Lagos",
      now: new Date("2026-10-31T10:00:00Z"),
      events: [
        { uid: "a@x", title: "Mid-term break", allDay: true, startDate: new Date("2026-10-26"), endDate: new Date("2026-10-30") },
        { uid: "b@x", title: "Parents' evening", location: "Main Hall, Block A", allDay: false, startTime: "17:00", endTime: "19:30", startDate: new Date("2026-11-05"), endDate: new Date("2026-11-05") },
      ],
    });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("X-WR-CALNAME:Test\\; School");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261026\r\nDTEND;VALUE=DATE:20261031"); // Fri 30th inclusive -> 31st exclusive
    expect(ics).toContain("DTSTART:20261105T160000Z\r\nDTEND:20261105T183000Z");
    expect(ics).toContain("LOCATION:Main Hall\\, Block A");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(icsDate(new Date("2026-01-02"))).toBe("20260102");
  });
});
