import { schoolToday } from "./schoolDate.js";
import { dayKey } from "./timetable.js";

const EPS = 0.004;
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * An invoice's payment plan, worked out from what has been paid so far.
 *
 * A plan is only a list of (amount, due date) parts. Nothing is stored about which part was paid:
 * money simply fills the parts in order, so refunds, late payments and later discounts can never
 * leave the schedule disagreeing with the invoice. If the invoice total is reduced after the plan
 * was made (a discount), the reduction comes off the end of the schedule.
 *
 * @returns null for an invoice without a plan, else
 *   { rows: [{ label, amount, dueDate, paid, due, state }], next, dueNow }
 *   state: paid | partial | upcoming | overdue.  dueNow: what should have been paid by today but hasn't been.
 */
export function installmentSchedule(invoice, now = new Date()) {
  const parts = invoice.plan?.installments;
  if (!parts?.length) return null;
  const today = schoolToday(now);
  let before = 0;
  const rows = parts.map((p, i) => {
    const upTo = Math.min(round2(before + p.amount), invoice.totalAmount);
    const amount = Math.max(round2(upTo - before), 0);
    const paid = Math.min(Math.max(round2(invoice.amountPaid - before), 0), amount);
    before = upTo;
    const due = round2(amount - paid);
    const late = dayKey(p.dueDate) < today;
    const state = due <= EPS ? "paid" : late ? "overdue" : paid > EPS ? "partial" : "upcoming";
    return { label: p.label || `Instalment ${i + 1}`, amount, dueDate: p.dueDate, paid, due, state };
  });
  const next = rows.find((r) => r.state !== "paid") ?? null;
  const dueNow = round2(rows.filter((r) => r.state !== "paid" && dayKey(r.dueDate) <= today).reduce((s, r) => s + r.due, 0));
  return { rows, next, dueNow };
}

/** The date this invoice's next payment falls due: the next unpaid instalment, or the invoice date if there's no plan. */
export function effectiveDueDate(invoice, now = new Date()) {
  const plan = installmentSchedule(invoice, now);
  return plan?.next?.dueDate ?? invoice.dueDate;
}

// The single source of truth for what an invoice's status SHOULD be right
// now, given its numbers and the current date. Persisted status is kept in
// sync on every real mutation (payment recorded, cancelled), but "became
// overdue purely because time passed" has no natural trigger without a
// background job — so API responses always run the invoice through this
// before sending it, rather than trusting a possibly-stale stored value.
export function computeInvoiceStatus(invoice) {
  if (invoice.status === "cancelled") return "cancelled";
  const balance = invoice.totalAmount - invoice.amountPaid;
  if (balance <= EPS) return "paid"; // small epsilon for float rounding
  const plan = installmentSchedule(invoice);
  // With a payment plan, "overdue" means an instalment is late, not that the final date has passed.
  const isPastDue = plan ? plan.next?.state === "overdue" : new Date() > new Date(invoice.dueDate);
  if (invoice.amountPaid > 0) return isPastDue ? "overdue" : "partially_paid";
  return isPastDue ? "overdue" : "unpaid";
}

// Applies computeInvoiceStatus to a plain object/response without touching
// the database — used for list/get responses so a merely-time-based status
// change doesn't require writing to every invoice on every read.
export function withComputedStatus(invoiceObj) {
  const plan = installmentSchedule(invoiceObj);
  return {
    ...invoiceObj,
    status: computeInvoiceStatus(invoiceObj),
    ...(plan ? { schedule: plan.rows, nextDue: plan.next, dueNow: plan.dueNow } : {}),
  };
}
