import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { emit } from "../utils/domainEvents.js";
import { computeInvoiceStatus, withComputedStatus } from "../utils/financeHelpers.js";
import { schoolToday } from "../utils/schoolDate.js";
import { dayKey } from "../utils/timetable.js";

const EPS = 0.004;
const round2 = (n) => Math.round(n * 100) / 100;

async function open(id) {
  const invoice = mongoose.isValidObjectId(id) ? await Invoice.findById(id) : null;
  if (!invoice) throw ApiError.notFound("Invoice not found");
  if (invoice.status === "cancelled") throw ApiError.badRequest("This invoice has been cancelled");
  if (computeInvoiceStatus(invoice.toObject()) === "paid") throw ApiError.badRequest("This invoice is already fully paid");
  return invoice;
}

/** Whether a proposed list of parts is sensible for this invoice. Returns the first problem, or null. */
export function planProblem(invoice, parts, today = schoolToday()) {
  const total = round2(parts.reduce((s, p) => s + p.amount, 0));
  if (Math.abs(total - invoice.totalAmount) > EPS) {
    return `The instalments add up to ${total.toFixed(2)} but the invoice is ${invoice.totalAmount.toFixed(2)}. They need to match exactly.`;
  }
  let before = 0;
  for (let i = 0; i < parts.length; i++) {
    const day = dayKey(parts[i].dueDate);
    if (i > 0 && day <= dayKey(parts[i - 1].dueDate)) return "Each instalment must fall due after the one before it.";
    before = round2(before + parts[i].amount);
    // A date already gone is fine only for a part that has actually been paid.
    if (day < today && before > invoice.amountPaid + EPS) return `Instalment ${i + 1} is due in the past but hasn't been paid. Choose a date from today.`;
  }
  return null;
}

// PUT /api/finance/invoices/:id/plan  { installments: [{ amount, dueDate, label? }] }
export const setPlan = asyncHandler(async (req, res) => {
  const invoice = await open(req.params.id);
  const parts = req.body.installments.map((p) => ({ label: p.label || undefined, amount: round2(p.amount), dueDate: dayKey(p.dueDate) }));
  const problem = planProblem(invoice, parts);
  if (problem) throw ApiError.badRequest(problem);

  const replacing = Boolean(invoice.plan?.installments?.length);
  invoice.plan = {
    installments: parts,
    originalDueDate: invoice.plan?.originalDueDate ?? invoice.dueDate,
    setBy: req.user._id,
    setAt: new Date(),
  };
  invoice.dueDate = parts[parts.length - 1].dueDate; // the invoice as a whole is due when the last part is
  invoice.status = computeInvoiceStatus(invoice.toObject());
  await invoice.save();
  await emit("invoice.planned", { invoiceId: invoice._id, setAt: invoice.plan.setAt });
  res.json({ success: true, message: replacing ? "Payment plan updated" : "Payment plan set", data: { invoice: withComputedStatus(invoice.toObject()) } });
});

// DELETE /api/finance/invoices/:id/plan — back to a single due date
export const removePlan = asyncHandler(async (req, res) => {
  const invoice = mongoose.isValidObjectId(req.params.id) ? await Invoice.findById(req.params.id) : null;
  if (!invoice) throw ApiError.notFound("Invoice not found");
  if (!invoice.plan?.installments?.length) throw ApiError.badRequest("This invoice has no payment plan");
  invoice.dueDate = invoice.plan.originalDueDate ?? invoice.dueDate;
  invoice.plan = undefined;
  invoice.status = computeInvoiceStatus(invoice.toObject());
  await invoice.save();
  res.json({ success: true, message: "Payment plan removed", data: { invoice: withComputedStatus(invoice.toObject()) } });
});
