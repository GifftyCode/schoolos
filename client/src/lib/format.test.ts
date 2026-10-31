import { describe, it, expect } from "vitest";
import { formatCurrency, formatDate, formatDateTime, formatDay, formatPercent } from "./format";

describe("format helpers", () => {
  it("formats Nigerian dates (day-month-year) in school time", () => {
    expect(formatDay("2026-10-26T12:00:00Z")).toBe("26 Oct 2026");
    expect(formatDateTime("2026-10-26T07:30:00Z")).toMatch(/26 Oct 2026.*08:30/); // Lagos is UTC+1
    expect(formatDate("2026-10-26", { day: "numeric", month: "long" })).toBe("26 October");
  });

  it("returns an empty string for missing or malformed dates instead of throwing", () => {
    for (const bad of [undefined, null, "", "not a date", "2026-13-45"] as unknown as string[]) {
      expect(formatDay(bad)).toBe("");
      expect(formatDateTime(bad)).toBe("");
      expect(formatDate(bad)).toBe("");
    }
  });

  it("formats naira and percentages", () => {
    expect(formatCurrency(450000)).toBe("₦450,000");
    expect(formatCurrency(18_200_000, "NGN", { compact: true })).toBe("₦18.2M");
    expect(formatPercent(94.8)).toBe("94.8%");
    expect(formatPercent(100)).toBe("100%");
    expect(formatPercent(null)).toBe("—");
  });
});
