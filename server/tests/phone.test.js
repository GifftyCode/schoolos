import { describe, it, expect } from "vitest";
import { normalizePhone } from "../utils/phone.js";

describe("normalizePhone", () => {
  it.each([
    ["08031234567", "2348031234567"],
    ["0803 123 4567", "2348031234567"],
    ["(0803) 123-4567", "2348031234567"],
    ["803 123 4567", "2348031234567"],
    ["+234 803 123 4567", "2348031234567"],
    ["+2348031234567", "2348031234567"],
    ["2348031234567", "2348031234567"],
    ["002348031234567", "2348031234567"],
    ["0701 234 5678", "2347012345678"],
    ["0905 555 0000", "2349055550000"],
  ])("turns %s into %s", (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it("accepts other countries in international form", () => {
    expect(normalizePhone("+44 7700 900123")).toBe("447700900123");
    expect(normalizePhone("+1 (415) 555-2671")).toBe("14155552671");
  });

  it.each([null, undefined, "", "   ", "abc", "0803123", "080312345678", "0603 123 4567", "+234 603 123 4567", "12345", "+0 123"])(
    "rejects %s",
    (input) => expect(normalizePhone(input)).toBeNull()
  );
});
