import crypto from "crypto";
import Invoice from "../models/Invoice.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Payment from "../models/Payment.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { getNextSequence } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { emit } from "../utils/domainEvents.js";
import { computeInvoiceStatus } from "../utils/financeHelpers.js";
import { fromMinor, initializeTransaction, toMinor, verifyTransaction } from "./paystack.js";

export const MIN_ONLINE_AMOUNT = 100; // naira; the final smaller balance may always be paid
const STUCK_AFTER_MS = 2 * 60_000;
const round2 = (n) => Math.round(n * 100) / 100;

/** Begin paying an invoice. The invoice and who may pay it have already been checked by the caller. */
export async function startOnlinePayment({ invoice, payer, amount }) {
  const status = computeInvoiceStatus(invoice.toObject());
  if (status === "cancelled") throw ApiError.badRequest("This invoice has been cancelled");
  if (status === "paid") throw ApiError.badRequest("This invoice is already fully paid");

  const balance = round2(invoice.totalAmount - invoice.amountPaid);
  const toPay = round2(amount ?? balance);
  if (toPay > balance + 0.004) throw ApiError.badRequest(`That's more than the outstanding balance of ${balance.toFixed(2)}`);
  if (toPay < Math.min(MIN_ONLINE_AMOUNT, balance) - 0.004) throw ApiError.badRequest(`The smallest online payment is ${MIN_ONLINE_AMOUNT}`);

  const settings = await SchoolSettings.getSettings();
  const reference = `IH-${invoice.invoiceNumber}-${crypto.randomBytes(5).toString("hex")}`;
  const data = await initializeTransaction({
    email: payer.email,
    amount: toPay,
    currency: settings.currency,
    reference,
    callbackUrl: `${env.CLIENT_URL}/dashboard/fees/payment-complete`,
    metadata: { invoice: invoice.invoiceNumber, student: String(invoice.student) },
  });

  await OnlinePayment.create({
    reference, invoice: invoice._id, student: invoice.student, payer: payer._id,
    amount: toPay, currency: settings.currency, authorizationUrl: data.authorization_url,
  });
  return { reference, authorizationUrl: data.authorization_url, amount: toPay };
}

/**
 * Confirm a payment with the gateway and record it, exactly once. Called both from the parent's return
 * page and from Paystack's webhook (whichever arrives first wins; the other sees "paid" and does nothing).
 * `event` is verified webhook data; without it we ask Paystack directly.
 * @returns the OnlinePayment, or null if the reference isn't ours.
 */
export async function settleByReference(reference, event) {
  let op = await OnlinePayment.findOne({ reference });
  if (!op) return null;
  if (["paid", "review"].includes(op.status)) return op; // a failed attempt can still be retried at the gateway, so it isn't final

  const data = event ?? (await verifyTransaction(reference));
  if (data.status !== "success") {
    // Failed or abandoned: say so, but stay open to a later success (the parent can retry on the same checkout).
    if (["failed", "abandoned", "reversed"].includes(data.status)) {
      op.status = "failed";
      op.gatewayMessage = data.gateway_response || data.status;
      await op.save();
    }
    return op;
  }

  // Claim it, so the webhook and the return page can't both record the payment.
  const claimed = await OnlinePayment.findOneAndUpdate(
    { _id: op._id, $or: [{ status: { $in: ["pending", "failed"] } }, { status: "processing", processingAt: { $lt: new Date(Date.now() - STUCK_AFTER_MS) } }] },
    { $set: { status: "processing", processingAt: new Date() } },
    { new: true }
  );
  if (!claimed) return OnlinePayment.findById(op._id); // someone else is finishing it
  op = claimed;

  try {
    if (toMinor(op.amount) !== Math.round(data.amount) || String(data.currency || op.currency).toUpperCase() !== String(op.currency).toUpperCase()) {
      op.status = "review";
      op.review = "amount_mismatch";
      op.gatewayAmount = fromMinor(data.amount);
      op.reviewNote = `We expected ${op.currency} ${op.amount.toFixed(2)} but Paystack reports ${data.currency} ${fromMinor(data.amount).toFixed(2)}.`;
      logger.error({ reference, expected: op.amount, got: data.amount }, "[payments] amount mismatch");
      await op.save();
      return op;
    }

    const invoice = await Invoice.findById(op.invoice);
    if (!invoice || invoice.status === "cancelled") {
      op.status = "review";
      op.review = "invoice_cancelled";
      op.gatewayAmount = fromMinor(data.amount);
      op.reviewNote = "The invoice was cancelled before this payment arrived. The money needs to be refunded.";
      await op.save();
      return op;
    }

    const seq = await getNextSequence("receipt");
    let payment;
    try {
      payment = await Payment.create({
        receiptNumber: `RCT-${String(seq).padStart(4, "0")}`, invoice: invoice._id, student: invoice.student,
        amount: op.amount, method: "paystack", reference: op.reference, gatewayReference: op.reference,
        notes: data.channel ? `Paid online (${data.channel})` : "Paid online", paidAt: data.paid_at ? new Date(data.paid_at) : new Date(), recordedBy: op.payer,
      });
    } catch (err) {
      if (err?.code !== 11000) throw err;
      payment = await Payment.findOne({ gatewayReference: op.reference }); // already recorded: just link it up
    }

    // Atomic add, so two payments landing together can't overwrite each other.
    const updated = await Invoice.findOneAndUpdate({ _id: invoice._id }, { $inc: { amountPaid: op.amount } }, { new: true });
    const newStatus = computeInvoiceStatus(updated.toObject());
    if (updated.status !== newStatus) await Invoice.updateOne({ _id: invoice._id }, { $set: { status: newStatus } });

    op.status = "paid";
    op.payment = payment._id;
    op.paidAt = payment.paidAt;
    op.channel = data.channel;
    if (round2(updated.amountPaid - updated.totalAmount) > 0.004) {
      // Settled by someone else (e.g. cash at the bursar's office) while the parent was paying online.
      op.review = "overpaid";
      op.reviewNote = `The invoice was already settled, so ${op.currency} ${round2(updated.amountPaid - updated.totalAmount).toFixed(2)} is an overpayment to refund or credit.`;
    }
    await op.save();
    await emit("payment.recorded", { paymentId: payment._id });
    return op;
  } catch (err) {
    // Couldn't finish: put it back so the next webhook retry or page visit tries again.
    await OnlinePayment.updateOne({ _id: op._id, status: "processing" }, { $set: { status: "pending" } });
    throw err;
  }
}
