import Invoice from "../models/Invoice.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Payment from "../models/Payment.js";
import Refund from "../models/Refund.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { logger } from "../config/logger.js";
import { ApiError } from "../utils/ApiError.js";
import { emit } from "../utils/domainEvents.js";
import { computeInvoiceStatus } from "../utils/financeHelpers.js";
import { createRefund, toMinor } from "./paystack.js";

const EPS = 0.004;
const round2 = (n) => Math.round(n * 100) / 100;

async function resyncStatus(invoiceId) {
  const inv = await Invoice.findById(invoiceId);
  if (!inv) return null;
  const status = computeInvoiceStatus(inv.toObject());
  if (inv.status !== status) await Invoice.updateOne({ _id: invoiceId }, { $set: { status } });
  return inv;
}

// ── Discounts ─────────────────────────────────────────────────────────────────

/** Reduce what an invoice asks for. It can never go below what has already been paid (that would be a refund instead). */
export async function applyDiscount(invoiceId, { amount, reason, kind = "discount" }, by, { notify = true } = {}) {
  const value = round2(amount);
  const updated = await Invoice.findOneAndUpdate(
    {
      _id: invoiceId,
      status: { $ne: "cancelled" },
      // Atomic guard: only if the unpaid part still covers the discount.
      $expr: { $gte: [{ $subtract: ["$totalAmount", "$amountPaid"] }, value - EPS] },
    },
    { $inc: { totalAmount: -value, discountAmount: value }, $push: { adjustments: { kind, amount: value, reason, by: by._id, at: new Date() } } },
    { new: true }
  );
  if (!updated) {
    const inv = await Invoice.findById(invoiceId);
    if (!inv) throw ApiError.notFound("Invoice not found");
    if (inv.status === "cancelled") throw ApiError.badRequest("This invoice has been cancelled");
    throw ApiError.badRequest(`A discount can't be more than what's still unpaid (${round2(inv.totalAmount - inv.amountPaid).toFixed(2)}). To give money back, record a refund instead.`);
  }
  const inv = await resyncStatus(invoiceId);
  if (notify) await emit("invoice.discounted", { invoiceId, amount: value, reason });
  return inv;
}

// ── Refunds ───────────────────────────────────────────────────────────────────

/** How much of a payment can still be handed back. */
export const refundable = (payment) => Math.max(round2(payment.amount - (payment.refundedAmount ?? 0)), 0);

/**
 * Refund (part of) a recorded payment. "paystack" sends the money back through Paystack to the original payer;
 * "manual" records money the school returned some other way (cash, bank transfer).
 */
export async function refundPayment(payment, { amount, reason, method }, by) {
  const value = round2(amount);
  if (method === "paystack" && (payment.method !== "paystack" || !payment.gatewayReference)) {
    throw ApiError.badRequest("Only payments made online can be refunded through Paystack. Record a manual refund instead.");
  }

  // Claim the amount first so two refunds can never add up to more than was paid.
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, $expr: { $lte: [{ $add: [{ $ifNull: ["$refundedAmount", 0] }, value] }, { $add: ["$amount", EPS] }] } },
    { $inc: { refundedAmount: value } },
    { new: true }
  );
  if (!claimed) throw ApiError.badRequest(`You can refund at most ${refundable(payment).toFixed(2)} of this payment`);

  let gateway;
  try {
    if (method === "paystack") gateway = await createRefund({ transaction: payment.gatewayReference, amount: value, reason });
  } catch (err) {
    await Payment.updateOne({ _id: payment._id }, { $inc: { refundedAmount: -value } }); // nothing left our hands: undo the claim
    throw err;
  }

  const settings = await SchoolSettings.getSettings();
  const refund = await Refund.create({
    payment: payment._id, invoice: payment.invoice, student: payment.student, amount: value, currency: settings.currency, reason, method,
    status: method === "paystack" ? "processing" : "processed", processedAt: method === "paystack" ? undefined : new Date(),
    gatewayTransaction: method === "paystack" ? payment.gatewayReference : undefined, gatewayRefundId: gateway?.id ? String(gateway.id) : undefined, createdBy: by._id,
  });

  await Invoice.updateOne({ _id: payment.invoice }, { $inc: { amountPaid: -value } });
  await resyncStatus(payment.invoice);

  // If this was a flagged overpayment, giving the money back resolves the flag.
  await OnlinePayment.updateMany({ payment: payment._id, review: { $exists: true }, resolvedAt: { $exists: false } }, { $set: { resolvedAt: new Date(), resolvedBy: by._id } });
  await emit("refund.recorded", { refundId: refund._id });
  return refund;
}

/** Refund money Paystack took that never became a receipt (a flagged amount-mismatch or cancelled-invoice payment). */
export async function refundUnrecorded(onlinePaymentId, { reason }, by) {
  const claimed = await OnlinePayment.findOneAndUpdate(
    { _id: onlinePaymentId, status: "review", payment: null, refunded: { $ne: true } },
    { $set: { refunded: true } },
    { new: true }
  );
  if (!claimed) throw ApiError.badRequest("There's nothing to refund for this payment, or it has already been refunded");

  const amount = claimed.gatewayAmount ?? claimed.amount;
  let gateway;
  try {
    gateway = await createRefund({ transaction: claimed.reference, amount, reason });
  } catch (err) {
    await OnlinePayment.updateOne({ _id: claimed._id }, { $set: { refunded: false } });
    throw err;
  }
  const refund = await Refund.create({
    onlinePayment: claimed._id, invoice: claimed.invoice, student: claimed.student, amount, currency: claimed.currency, reason, method: "paystack",
    status: "processing", gatewayTransaction: claimed.reference, gatewayRefundId: gateway?.id ? String(gateway.id) : undefined, createdBy: by._id,
  });
  await OnlinePayment.updateOne({ _id: claimed._id }, { $set: { resolvedAt: new Date(), resolvedBy: by._id } });
  await emit("refund.recorded", { refundId: refund._id });
  return refund;
}

/** Paystack tells us how a refund ended (refund.processed / refund.failed). Safe to receive more than once. */
export async function settleRefundEvent(event, data) {
  const transaction = data?.transaction_reference ?? data?.transaction?.reference;
  if (!transaction) return null;
  const amountMatch = data.amount ? { amount: Math.round(data.amount) / 100 } : {};
  const refund = await Refund.findOne({ gatewayTransaction: transaction, status: "processing", ...amountMatch }).sort({ createdAt: 1 });
  if (!refund) return null;

  if (event === "refund.processed") {
    refund.status = "processed";
    refund.processedAt = new Date();
    await refund.save();
    return refund;
  }

  // Failed: the money never left, so put the books back as they were and tell finance.
  const flipped = await Refund.findOneAndUpdate({ _id: refund._id, status: "processing" }, { $set: { status: "failed", failureNote: data.merchant_note || data.status || "Paystack could not complete this refund" } }, { new: true });
  if (!flipped) return refund;
  logger.error({ refund: String(refund._id), transaction }, "[refunds] Paystack failed a refund; reversing");
  if (refund.payment) {
    await Payment.updateOne({ _id: refund.payment }, { $inc: { refundedAmount: -refund.amount } });
    await Invoice.updateOne({ _id: refund.invoice }, { $inc: { amountPaid: refund.amount } });
    await resyncStatus(refund.invoice);
  } else if (refund.onlinePayment) {
    await OnlinePayment.updateOne({ _id: refund.onlinePayment }, { $set: { refunded: false }, $unset: { resolvedAt: 1, resolvedBy: 1 } });
  }
  return flipped;
}

export { toMinor };
