// Pure payroll arithmetic: no database, no dates. Everything is in naira, rounded to the kobo.
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const pct = (amount, rate) => round2((amount * rate) / 100);

/** Income tax on an ANNUAL taxable income, from cumulative bands. */
export function incomeTax(annualTaxable, bands) {
  let tax = 0;
  let floor = 0;
  for (const band of bands) {
    if (annualTaxable <= floor) break;
    const top = band.upTo ?? Infinity;
    tax += (Math.min(annualTaxable, top) - floor) * (band.rate / 100);
    floor = top;
  }
  return round2(tax);
}

export const rentRelief = (annualRent, s) => (annualRent > 0 ? Math.min(pct(annualRent, s.rentReliefRate), s.rentReliefCap) : 0);

/**
 * One person's pay for one month.
 *
 * @param comp   { basic, housing, transport, allowances: [{name, amount}], annualRent }  (monthly amounts)
 * @param opts   { nhf, adjustments: [{label, amount}]  (+ earns, - deducts),
 *                 unpaidDays, workingDays  (unpaid leave in the month, and the month's working days) }
 * @param s      the payroll settings (bands and rates)
 *
 * Tax is worked out on the month's pay annualised (x12), less pension, NHF and rent relief, then divided by 12.
 * That is the usual PAYE method; a one-off bonus in a month is therefore taxed as if it recurred, which is
 * conservative. HR can correct this through the adjustments if their accountant prefers another treatment.
 */
export function computePay(comp, opts, s) {
  const allowances = (comp.allowances ?? []).reduce((t, a) => t + a.amount, 0);
  const regular = round2(comp.basic + comp.housing + comp.transport + allowances);

  const adjustments = opts.adjustments ?? [];
  const extraEarnings = round2(adjustments.filter((a) => a.amount > 0).reduce((t, a) => t + a.amount, 0));
  const otherDeductions = round2(-adjustments.filter((a) => a.amount < 0).reduce((t, a) => t + a.amount, 0));

  const gross = round2(regular + extraEarnings);
  const unpaidDays = opts.unpaidDays ?? 0;
  const unpaidLeave = opts.workingDays > 0 && unpaidDays > 0 ? Math.min(round2((regular / opts.workingDays) * unpaidDays), regular) : 0;

  const pensionable = round2(comp.basic + comp.housing + comp.transport);
  const pension = pct(pensionable, s.pensionEmployeeRate);
  const nhf = opts.nhf ? pct(comp.basic, s.nhfRate) : 0;

  const annualTaxable = Math.max(round2((gross - unpaidLeave - pension - nhf) * 12 - rentRelief(comp.annualRent ?? 0, s)), 0);
  const paye = round2(incomeTax(annualTaxable, s.bands) / 12);

  const deductions = round2(unpaidLeave + pension + nhf + paye + otherDeductions);
  return {
    basic: comp.basic, housing: comp.housing, transport: comp.transport, allowances: comp.allowances ?? [],
    extraEarnings, gross,
    unpaidLeave, pension, nhf, paye, otherDeductions, deductions,
    net: round2(gross - deductions),
    employerPension: pct(pensionable, s.pensionEmployerRate),
    annualTaxable,
  };
}
