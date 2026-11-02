import { describe, it, expect } from "vitest";
import { DEFAULT_PAYROLL_SETTINGS as S } from "../models/PayrollSettings.js";
import { incomeTax, rentRelief, computePay } from "../utils/payrollMath.js";

describe("income tax bands", () => {
  const tax = (n) => incomeTax(n, S.bands);
  it("charges nothing up to the first band, then each band's rate on its slice", () => {
    expect(tax(0)).toBe(0);
    expect(tax(800_000)).toBe(0);
    expect(tax(1_800_000)).toBe(150_000); // 1,000,000 at 15%
    expect(tax(3_000_000)).toBe(330_000); // 2,200,000 at 15%
    expect(tax(12_000_000)).toBe(330_000 + 1_620_000); // + 9,000,000 at 18%
    expect(tax(25_000_000)).toBe(1_950_000 + 2_730_000); // + 13,000,000 at 21%
    expect(tax(50_000_000)).toBe(4_680_000 + 5_750_000); // + 25,000,000 at 23%
    expect(tax(60_000_000)).toBe(10_430_000 + 2_500_000); // + 10,000,000 at 25%
  });

  it("works with the school's own bands, including a single flat rate", () => {
    expect(incomeTax(1_000_000, [{ upTo: null, rate: 10 }])).toBe(100_000);
    expect(incomeTax(1_000_000, [])).toBe(0);
  });
});

describe("rent relief", () => {
  it("is a share of rent paid, capped", () => {
    expect(rentRelief(0, S)).toBe(0);
    expect(rentRelief(1_000_000, S)).toBe(200_000);
    expect(rentRelief(4_000_000, S)).toBe(500_000);
  });
});

describe("monthly pay", () => {
  const comp = { basic: 200_000, housing: 100_000, transport: 50_000, allowances: [{ name: "Responsibility", amount: 50_000 }], annualRent: 0 };

  it("takes pension, then taxes what's left", () => {
    const p = computePay(comp, {}, S);
    expect(p.gross).toBe(400_000);
    expect(p.pension).toBe(28_000); // 8% of 350,000 (basic + housing + transport)
    expect(p.employerPension).toBe(35_000);
    expect(p.annualTaxable).toBe(4_464_000); // (400,000 - 28,000) x 12
    // 0 on 800k, 15% on 2.2m = 330k, 18% on 1,464,000 = 263,520  -> 593,520 / 12
    expect(p.paye).toBe(49_460);
    expect(p.nhf).toBe(0);
    expect(p.deductions).toBe(77_460);
    expect(p.net).toBe(322_540);
  });

  it("NHF is a share of basic, only for those who contribute", () => {
    const p = computePay(comp, { nhf: true }, S);
    expect(p.nhf).toBe(5_000); // 2.5% of 200,000
    expect(p.net).toBeLessThan(322_540);
  });

  it("rent relief lowers the taxable income", () => {
    const base = computePay(comp, {}, S);
    const withRent = computePay({ ...comp, annualRent: 2_000_000 }, {}, S);
    expect(withRent.annualTaxable).toBe(base.annualTaxable - 400_000);
    expect(withRent.paye).toBeLessThan(base.paye);
  });

  it("someone earning under the tax-free band pays no PAYE", () => {
    const p = computePay({ basic: 40_000, housing: 10_000, transport: 5_000, allowances: [], annualRent: 0 }, {}, S);
    expect(p.paye).toBe(0);
    expect(p.net).toBe(p.gross - p.pension);
  });

  it("one-off earnings and deductions are applied and taxed accordingly", () => {
    const p = computePay(comp, { adjustments: [{ label: "Exam marking", amount: 30_000 }, { label: "Salary advance repayment", amount: -20_000 }] }, S);
    expect(p.extraEarnings).toBe(30_000);
    expect(p.otherDeductions).toBe(20_000);
    expect(p.gross).toBe(430_000);
    expect(p.net).toBe(p.gross - p.deductions);
    expect(p.pension).toBe(28_000); // bonuses aren't pensionable
  });

  it("unpaid leave takes off a day's pay for each day, never more than the month", () => {
    const p = computePay(comp, { unpaidDays: 2, workingDays: 20 }, S);
    expect(p.unpaidLeave).toBe(40_000); // 400,000 / 20 x 2
    const all = computePay(comp, { unpaidDays: 99, workingDays: 20 }, S);
    expect(all.unpaidLeave).toBe(400_000);
    expect(computePay(comp, { unpaidDays: 2, workingDays: 0 }, S).unpaidLeave).toBe(0); // no working days: nothing to divide
  });

  it("rounds to the kobo", () => {
    const p = computePay({ basic: 123_456.78, housing: 0, transport: 0, allowances: [], annualRent: 0 }, {}, S);
    for (const v of [p.pension, p.paye, p.net, p.gross, p.deductions]) expect(Math.round(v * 100)).toBeCloseTo(v * 100, 6);
  });

  it("a negative net is reported, not hidden", () => {
    const p = computePay(comp, { adjustments: [{ label: "Large recovery", amount: -900_000 }] }, S);
    expect(p.net).toBeLessThan(0);
  });
});
