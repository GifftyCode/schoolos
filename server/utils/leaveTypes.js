// The kinds of leave staff can take. Entitlements are in WORKING days per calendar year (Mon–Fri, not counting
// whole-school holidays) and can be changed by HR in the leave policy; these are the starting figures.
//   null = no allowance to run out of (unpaid leave).
//   backdateDays = how many days after the fact a request may still be made (sick leave is often reported late).
export const LEAVE_TYPES = {
  annual: { label: "Annual leave", days: 20, paid: true, backdateDays: 0 },
  sick: { label: "Sick leave", days: 12, paid: true, backdateDays: 14 },
  compassionate: { label: "Compassionate leave", days: 5, paid: true, backdateDays: 7 },
  maternity: { label: "Maternity leave", days: 60, paid: true, backdateDays: 0 }, // 12 weeks, as working days
  paternity: { label: "Paternity leave", days: 10, paid: true, backdateDays: 7 },
  study: { label: "Study / exam leave", days: 5, paid: true, backdateDays: 0 },
  unpaid: { label: "Unpaid leave", days: null, paid: false, backdateDays: 0 },
};

export const LEAVE_TYPE_IDS = Object.keys(LEAVE_TYPES);
