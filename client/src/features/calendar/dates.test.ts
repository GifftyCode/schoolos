import { describe, it, expect } from "vitest";
import { addDays, addMonths, eventOnDay, monthGrid, timeLabel } from "./dates";
import type { CalendarEvent } from "@/types/calendar";

const ev = (o: Partial<CalendarEvent>): CalendarEvent => ({
  _id: "1", title: "x", description: "", type: "event", location: "", startDate: "2026-10-26", endDate: "2026-10-26",
  allDay: true, startTime: null, endTime: null, audienceRoles: [], classes: [], derived: false, ...o,
});

describe("monthGrid", () => {
  it("always shows 6 Monday-first weeks", () => {
    const grid = monthGrid(2026, 9); // October 2026 starts on a Thursday
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-09-28"); // the Monday before
    expect(grid[3]).toBe("2026-10-01");
    expect(grid).toContain("2026-10-31");
    expect(new Date(`${grid[0]}T00:00:00Z`).getUTCDay()).toBe(1);
  });
  it("handles a month that starts on Monday (no leading days from the previous month)", () => {
    expect(monthGrid(2026, 5)[0]).toBe("2026-06-01"); // 1 June 2026 is a Monday
  });
});

describe("date helpers", () => {
  it("rolls months across year ends", () => {
    expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("matches multi-day events on every day they span, inclusive", () => {
    const e = ev({ startDate: "2026-10-26", endDate: "2026-10-30" });
    expect(["2026-10-25", "2026-10-26", "2026-10-30", "2026-10-31"].map((d) => eventOnDay(e, d))).toEqual([false, true, true, false]);
  });
  it("labels times", () => {
    expect(timeLabel(ev({}))).toBe("All day");
    expect(timeLabel(ev({ allDay: false, startTime: "09:00", endTime: "10:30" }))).toBe("09:00–10:30");
    expect(timeLabel(ev({ allDay: false, startTime: "09:00" }))).toBe("09:00");
  });
});
