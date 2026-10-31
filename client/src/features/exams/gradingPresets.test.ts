import { describe, it, expect } from "vitest";
import { GRADING_PRESETS, checkBands } from "./gradingPresets";

describe("grading presets", () => {
  it.each(GRADING_PRESETS)("$label covers 0–100% with no gaps or overlaps", (preset) => {
    expect(checkBands(preset.bands)).toBeNull();
  });

  it("WAEC has the nine standard grades in order", () => {
    const waec = GRADING_PRESETS.find((p) => p.id === "waec")!;
    expect(waec.bands.map((b) => b.grade)).toEqual(["A1", "B2", "B3", "C4", "C5", "C6", "D7", "E8", "F9"]);
  });
});

describe("checkBands", () => {
  const band = (grade: string, minScore: number, maxScore: number) => ({ grade, minScore, maxScore, remark: "" });
  it("detects gaps, overlaps and missing coverage", () => {
    expect(checkBands([band("A", 70, 100), band("F", 0, 59)])).toBe("Nothing covers 60–69%.");
    expect(checkBands([band("A", 60, 100), band("F", 0, 65)])).toBe("F and A overlap.");
    expect(checkBands([band("A", 50, 100)])).toBe("Nothing covers 0–49%.");
    expect(checkBands([band("F", 0, 60)])).toBe("Nothing covers 61–100%.");
    expect(checkBands([])).toBe("Add at least one grade.");
  });
});
