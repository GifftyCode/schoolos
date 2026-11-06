import { describe, it, expect, afterEach } from "vitest";
import { currencySymbol, getRegion, resetRegion, setRegion } from "./region";
import { formatCurrency, formatDay, formatNumber } from "./format";
import { checkBands, GRADING_PRESETS } from "@/features/exams/gradingPresets";

afterEach(() => { resetRegion(); localStorage.clear(); });

const set = (r: Partial<ReturnType<typeof getRegion>>) => setRegion({ ...getRegion(), ...r });
const noon = new Date("2026-11-03T12:00:00Z");

describe("a school's region", () => {
  it("starts as Nigeria, so nothing changes for the first school", () => {
    expect(getRegion()).toMatchObject({ country: "NG", locale: "en-NG", timezone: "Africa/Lagos", currency: "NGN" });
    expect(formatCurrency(1500000)).toMatch(/₦\s?1,500,000/);
    expect(formatDay(noon)).toBe("3 Nov 2026");
    expect(currencySymbol()).toBe("₦");
  });

  it("writes money in the school's own currency and style", () => {
    set({ country: "GB", locale: "en-GB", timezone: "Europe/London", currency: "GBP" });
    expect(formatCurrency(1500)).toBe("£1,500");
    expect(currencySymbol()).toBe("£");
    set({ country: "US", locale: "en-US", timezone: "America/New_York", currency: "USD" });
    expect(formatCurrency(1500.5)).toBe("$1,500.5");
    expect(currencySymbol()).toBe("$");
    set({ country: "GH", locale: "en-GH", currency: "GHS" });
    expect(formatCurrency(250)).toMatch(/GH₵\s?250|GHS\s?250/);
  });

  it("writes dates the way that country reads them, in the school's time zone", () => {
    set({ locale: "en-GB", timezone: "Europe/London" });
    expect(formatDay(noon)).toBe("3 Nov 2026");
    set({ locale: "en-US", timezone: "America/New_York" });
    expect(formatDay(noon)).toBe("Nov 3, 2026"); // month first, as Americans read it
    // 23:30 UTC on 3 Nov is already 4 Nov in Lagos but still 3 Nov in New York
    expect(formatDay(new Date("2026-11-03T23:30:00Z"))).toBe("Nov 3, 2026");
    set({ locale: "en-NG", timezone: "Africa/Lagos" });
    expect(formatDay(new Date("2026-11-03T23:30:00Z"))).toBe("4 Nov 2026");
  });

  it("groups numbers the local way", () => {
    set({ locale: "en-IN" });
    expect(formatNumber(1234567)).toBe("12,34,567");
    set({ locale: "en-GB" });
    expect(formatNumber(1234567)).toBe("1,234,567");
  });

  it("remembers the last profile and tags the page with its language", () => {
    setRegion({ country: "KE", countryName: "Kenya", locale: "en-KE", timezone: "Africa/Nairobi", dial: "254", currency: "KES" });
    expect(JSON.parse(localStorage.getItem("ih-region")!).country).toBe("KE");
    expect(document.documentElement.lang).toBe("en-KE");
  });
});

describe("grading scales for different curricula", () => {
  it("covers Nigerian, British, IB and American schools", () => {
    const ids = GRADING_PRESETS.map((p) => p.id);
    for (const id of ["waec", "igcse", "gcse", "a-level", "ib", "us-letter", "nigerian-af"]) expect(ids).toContain(id);
  });
  it("every scale covers 0 to 100 with no gaps or overlaps", () => {
    for (const p of GRADING_PRESETS) expect(checkBands(p.bands), p.id).toBeNull();
  });
});
