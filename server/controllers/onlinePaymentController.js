import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Student from "../models/Student.js";
import { logger } from "../config/logger.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";
import { isPaystackConfigured, isValidSignature } from "../services/paystack.js";
import { settleRefundEvent } from "../services/refunds.js";
import { MIN_ONLINE_AMOUNT, settleByReference, startOnlinePayment } from "../services/onlinePayments.js";

const FINANCE = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

const toItem = (op) => ({
  _id: op._id, reference: op.reference, status: op.status, amount: op.amount, currency: op.currency, channel: op.channel || null,
  review: op.review || null, reviewNote: op.reviewNote || null, paidAt: op.paidAt || null, createdAt: op.createdAt,
  gatewayMessage: op.gatewayMessage || null, gatewayAmount: op.gatewayAmount ?? null, refunded: Boolean(op.refunded), hasPayment: Boolean(op.payment), resolvedAt: op.resolvedAt || null,
  invoice: op.invoice?.invoiceNumber ? { id: op.invoice._id, number: op.invoice.invoiceNumber } : { id: op.invoice, number: "" },
  student: op.student?.user ? { id: op.student._id, name: `${op.student.user.firstName} ${op.student.user.lastName}` } : null,
  payer: op.payer?.firstName ? `${op.payer.firstName} ${op.payer.lastName}` : null,
  receiptId: op.payment?._id ?? op.payment ?? null,
});

// GET /api/finance/payment-options — lets the Fees page decide whether to offer "Pay online"
export const paymentOptions = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { online: isPaystackConfigured(), minimum: MIN_ONLINE_AMOUNT } });
});

// POST /api/finance/invoices/:id/pay-online  { amount? }  — parents only
export const payOnline = asyncHandler(async (req, res) => {
  if (req.user.role !== ROLES.PARENT) throw ApiError.forbidden("Only a parent or guardian can pay an invoice online");
  const invoice = mongoose.isValidObjectId(req.params.id) ? await Invoice.findById(req.params.id) : null;
  if (!invoice) throw ApiError.notFound("Invoice not found");
  const student = await Student.findById(invoice.student).populate("guardians.parent", "_id");
  await assertCanViewStudent(req.user, student); // must be this child's guardian
  const out = await startOnlinePayment({ invoice, payer: req.user, amount: req.body.amount });
  res.status(201).json({ success: true, data: out });
});

// GET /api/finance/online-payments/:reference/verify — the return page asks "did it go through?"
export const verifyOnline = asyncHandler(async (req, res) => {
  const op = await OnlinePayment.findOne({ reference: req.params.reference });
  // Someone else's payment is "not found", same as an unknown reference.
  if (!op || (!FINANCE.includes(req.user.role) && String(op.payer) !== String(req.user._id))) throw ApiError.notFound("Payment not found");
  const settled = await settleByReference(op.reference);
  await settled.populate([{ path: "invoice", select: "invoiceNumber" }, { path: "payment", select: "receiptNumber" }]);
  res.json({ success: true, data: { payment: { ...toItem(settled), receiptNumber: settled.payment?.receiptNumber ?? null } } });
});

// GET /api/finance/online-payments?status=&review=&page=&limit=  — finance
export const listOnline = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (["pending", "paid", "failed", "review"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.attention === "true") Object.assign(filter, { review: { $exists: true }, resolvedAt: { $exists: false } });
  const [items, total, attention] = await Promise.all([
    OnlinePayment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate("invoice", "invoiceNumber").populate("payer", "firstName lastName").populate("payment", "receiptNumber")
      .populate({ path: "student", select: "user", populate: { path: "user", select: "firstName lastName" } }),
    OnlinePayment.countDocuments(filter),
    OnlinePayment.countDocuments({ review: { $exists: true }, resolvedAt: { $exists: false } }),
  ]);
  res.json({ success: true, data: { ...paginatedResponse({ items: items.map(toItem), total, page, limit }), attention } });
});

// POST /api/finance/online-payments/:id/resolve — finance marks a flagged payment as dealt with (refunded, credited…)
export const resolve = asyncHandler(async (req, res) => {
  const op = mongoose.isValidObjectId(req.params.id) ? await OnlinePayment.findById(req.params.id) : null;
  if (!op || !op.review) throw ApiError.notFound("Nothing to resolve here");
  op.resolvedAt = new Date();
  op.resolvedBy = req.user._id;
  await op.save();
  res.json({ success: true, message: "Marked as resolved" });
});

// POST /api/webhooks/paystack — public; authenticated by signature, never by login
export const paystackWebhook = asyncHandler(async (req, res) => {
  if (!isValidSignature(req.rawBody, req.get("x-paystack-signature"))) {
    logger.warn({ ip: req.ip }, "[paystack] webhook with a bad signature");
    return res.sendStatus(401);
  }
  const { event, data } = req.body ?? {};
  if (event === "charge.success" && data?.reference) {
    // A thrown error returns 500, so Paystack retries later: that's what we want if the database blipped.
    await settleByReference(data.reference, data);
  }
  if ((event === "refund.processed" || event === "refund.failed") && data) await settleRefundEvent(event, data);
  res.sendStatus(200); // everything else is acknowledged and ignored
});
