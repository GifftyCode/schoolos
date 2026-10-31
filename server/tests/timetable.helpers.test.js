import { describe, it, expect } from "vitest";
import { timesOverlap, weekDates, mondayOf, isoWeekday, findTermForDate, isValidTime } from "../utils/timetable.js";

describe("timesOverlap", () => {
  const a = { startTime: "08:00", endTime: "08:40" };
  it("detects overlap and containment", () => {
    expect(timesOverlap(a, { startTime: "08:30", endTime: "09:10" })).toBe(true);
    expect(timesOverlap(a, { startTime: "08:10", endTime: "08:20" })).toBe(true);
  });
  it("treats back-to-back periods as separate", () => {
    expect(timesOverlap(a, { startTime: "08:40", endTime: "09:20" })).toBe(false);
    expect(timesOverlap({ startTime: "07:00", endTime: "08:00" }, a)).toBe(false);
  });
});

describe("time validation", () => {
  it("accepts 24h HH:mm only", () => {
    expect(["00:00", "08:05", "23:59"].every(isValidTime)).toBe(true);
    expect(["8:00", "24:00", "08:60", "08:00am", ""].some(isValidTime)).toBe(false);
  });
});

describe("week maths (ISO, Monday-first, UTC)", () => {
  it("treats Sunday as the end of the week, not the start", () => {
    // 2026-11-01 is a Sunday
    expect(isoWeekday(new Date("2026-11-01"))).toBe(7);
    expect(mondayOf("2026-11-01").toISOString().slice(0, 10)).toBe("2026-10-26");
  });
  it("returns Monday–Friday", () => {
    const days = weekDates("2026-10-29");
    expect(days.map((d) => d.date.toISOString().slice(0, 10))).toEqual([
      "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30",
    ]);
    expect(days.map((d) => d.dayOfWeek)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("findTermForDate", () => {
  const settings = {
    academicYears: [{ label: "2026/27", terms: [
      { name: "Term 1", startDate: new Date("2026-09-14"), endDate: new Date("2026-12-11") },
      { name: "Term 2", startDate: new Date("2027-01-11"), endDate: new Date("2027-03-26") },
    ] }],
  };
  it("includes both boundary days", () => {
    expect(findTermForDate(settings, new Date("2026-09-14"))?.term.name).toBe("Term 1");
    expect(findTermForDate(settings, new Date("2026-12-11T18:00:00Z"))?.term.name).toBe("Term 1");
  });
  it("returns null during holidays", () => {
    expect(findTermForDate(settings, new Date("2026-12-25"))).toBeNull();
  });
});
