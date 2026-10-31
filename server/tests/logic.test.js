import { describe, it, expect } from "vitest";
import { getGradeForPercentage } from "../utils/grading.js";
import { computeInvoiceStatus } from "../utils/financeHelpers.js";

const bands = [
  { grade: "A", minScore: 75, maxScore: 100, remark: "Excellent" },
  { grade: "B", minScore: 65, maxScore: 74, remark: "Very Good" },
  { grade: "F", minScore: 0, maxScore: 44, remark: "Fail" },
];

describe("getGradeForPercentage", () => {
  it("resolves boundaries inclusively", () => {
    expect(getGradeForPercentage(75, bands).grade).toBe("A");
    expect(getGradeForPercentage(74, bands).grade).toBe("B");
    expect(getGradeForPercentage(0, bands).grade).toBe("F");
  });
  it("treats whole-number bands as covering the decimals up to the next number", () => {
    expect(getGradeForPercentage(74.5, bands).grade).toBe("B"); // between B (65–74) and A (75–100)
    expect(getGradeForPercentage(74.9, bands).grade).toBe("B");
    expect(getGradeForPercentage(44.9, bands).grade).toBe("F");
    expect(getGradeForPercentage(100, bands).grade).toBe("A");
  });
  it("respects decimal band limits exactly", () => {
    const decimal = [{ grade: "A", minScore: 70, maxScore: 100 }, { grade: "B", minScore: 60, maxScore: 69.9 }];
    expect(getGradeForPercentage(69.9, decimal).grade).toBe("B");
    expect(getGradeForPercentage(60, decimal).grade).toBe("B");
  });
  it("returns null with no score, no bands, or an uncovered score", () => {
    expect(getGradeForPercentage(null, bands)).toBeNull();
    expect(getGradeForPercentage(80, [])).toBeNull();
    expect(getGradeForPercentage(50, bands)).toBeNull();
  });
});

describe("computeInvoiceStatus", () => {
  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 86_400_000);
  const inv = (o) => ({ status: "unpaid", totalAmount: 1000, amountPaid: 0, dueDate: future, ...o });

  it("covers the lifecycle", () => {
    expect(computeInvoiceStatus(inv({}))).toBe("unpaid");
    expect(computeInvoiceStatus(inv({ amountPaid: 400 }))).toBe("partially_paid");
    expect(computeInvoiceStatus(inv({ amountPaid: 1000 }))).toBe("paid");
    expect(computeInvoiceStatus(inv({ dueDate: past }))).toBe("overdue");
    expect(computeInvoiceStatus(inv({ dueDate: past, amountPaid: 400 }))).toBe("overdue");
  });
  it("keeps paid and cancelled terminal", () => {
    expect(computeInvoiceStatus(inv({ dueDate: past, amountPaid: 1000 }))).toBe("paid");
    expect(computeInvoiceStatus(inv({ status: "cancelled", dueDate: past }))).toBe("cancelled");
  });
  it("tolerates float rounding", () => {
    expect(computeInvoiceStatus(inv({ totalAmount: 0.3, amountPaid: 0.1 + 0.2 }))).toBe("paid");
  });
});
