import Invoice from "../models/Invoice.js";
import Scholarship from "../models/Scholarship.js";
import { logger } from "../config/logger.js";
import { applyDiscount } from "./refunds.js";

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (x) => String(x?._id ?? x);

/** Does this scholarship apply to an invoice for this year and term? */
export const coversInvoice = (s, invoice) =>
  s.status === "active" && sid(s.academicYearId) === sid(invoice.academicYearId) && (s.termIds.length === 0 || s.termIds.some((t) => sid(t) === sid(invoice.termId)));

/**
 * What a scholarship takes off an invoice right now: its percentage (or fixed amount) of the fees it covers, never more than
 * its own cap, and never more than is still unpaid. The basis is the invoice's gross items, so two scholarships don't compound.
 */
export function awardFor(s, invoice) {
  const covered = invoice.items.filter((i) => s.covers.length === 0 || s.covers.includes(i.category ?? "other")).reduce((n, i) => n + i.amount, 0);
  if (covered <= 0) return 0;
  let amount = s.kind === "percent" ? (covered * Math.min(s.value, 100)) / 100 : Math.min(s.value, covered);
  if (s.capPerInvoice) amount = Math.min(amount, s.capPerInvoice);
  const unpaid = Math.max(invoice.totalAmount - invoice.amountPaid, 0);
  return round2(Math.min(amount, unpaid));
}

/** Apply one scholarship to one invoice, once. Returns the amount taken off (0 if nothing applied). */
export async function applyOne(scholarship, invoiceId, by, { notify = false } = {}) {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice || invoice.status === "cancelled" || !coversInvoice(scholarship, invoice)) return 0;
  const amount = awardFor(scholarship, invoice);
  if (amount <= 0) return 0;
  // Claim the invoice first, so a retry or a second click can't apply the same scholarship twice.
  const claimed = await Scholarship.updateOne(
    { _id: scholarship._id, status: "active", "applied.invoice": { $ne: invoice._id } },
    { $push: { applied: { invoice: invoice._id, amount, at: new Date() } } }
  );
  if (claimed.modifiedCount === 0) return 0;
  try {
    await applyDiscount(invoice._id, { amount, reason: `${scholarship.name} (${scholarship.academicYearLabel})`, kind: "scholarship" }, by, { notify });
    return amount;
  } catch (err) {
    await Scholarship.updateOne({ _id: scholarship._id }, { $pull: { applied: { invoice: invoice._id } } }); // couldn't apply: free the claim
    logger.warn({ err: err.message, scholarship: String(scholarship._id), invoice: String(invoice._id) }, "[scholarship] could not apply");
    return 0;
  }
}

/** Called when an invoice is issued: apply every active scholarship the student holds for that term. Quietly; the parent's "new invoice" notice shows the final amount. */
export async function applyOnIssue(invoice, by) {
  const holders = await Scholarship.find({ student: invoice.student, status: "active", academicYearId: invoice.academicYearId }).sort({ createdAt: 1 });
  let total = 0;
  for (const s of holders) if (coversInvoice(s, invoice)) total += await applyOne(s, invoice._id, by);
  return round2(total);
}

/** Apply a scholarship to the student's existing unpaid invoices it hasn't touched yet (for an award made part-way through a term). */
export async function applyToExisting(scholarship, by) {
  const invoices = await Invoice.find({ student: scholarship.student, academicYearId: scholarship.academicYearId, status: { $in: ["unpaid", "partially_paid", "overdue"] } }).sort({ createdAt: 1 });
  const done = [];
  for (const inv of invoices) {
    const amount = await applyOne(scholarship, inv._id, by, { notify: true });
    if (amount > 0) done.push({ invoice: inv.invoiceNumber, amount });
  }
  return done;
}
