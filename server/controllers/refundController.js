import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Payment from "../models/Payment.js";
import Refund from "../models/Refund.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { withComputedStatus } from "../utils/financeHelpers.js";
import { applyDiscount, refundPayment, refundUnrecorded } from "../services/refunds.js";

const byId = (Model, id, what) => (mongoose.isValidObjectId(id) ? Model.findById(id) : Promise.resolve(null)).then((d) => { if (!d) throw ApiError.notFound(`${what} not found`); return d; });

// POST /api/finance/invoices/:id/discount
export const discount = asyncHandler(async (req, res) => {
  await byId(Invoice, req.params.id, "Invoice");
  const invoice = await applyDiscount(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, message: "Discount applied", data: { invoice: withComputedStatus(invoice.toObject()) } });
});

// POST /api/finance/payments/:id/refund
export const refund = asyncHandler(async (req, res) => {
  const payment = await byId(Payment, req.params.id, "Payment");
  const r = await refundPayment(payment, req.body, req.user);
  res.status(201).json({ success: true, message: r.status === "processing" ? "Refund sent to Paystack" : "Refund recorded", data: { refund: r } });
});

// POST /api/finance/online-payments/:id/refund
export const refundHeldPayment = asyncHandler(async (req, res) => {
  await byId(OnlinePayment, req.params.id, "Payment");
  const r = await refundUnrecorded(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, message: "Refund sent to Paystack", data: { refund: r } });
});

// GET /api/finance/refunds?status=&page=&limit=
export const listRefunds = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = ["processed", "processing", "failed"].includes(req.query.status) ? { status: req.query.status } : {};
  const [rows, total] = await Promise.all([
    Refund.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate("invoice", "invoiceNumber").populate("createdBy", "firstName lastName").populate("payment", "receiptNumber")
      .populate({ path: "student", select: "user", populate: { path: "user", select: "firstName lastName" } }),
    Refund.countDocuments(filter),
  ]);
  const items = rows.map((r) => ({
    _id: r._id, amount: r.amount, currency: r.currency, reason: r.reason, method: r.method, status: r.status, failureNote: r.failureNote || null,
    createdAt: r.createdAt, processedAt: r.processedAt || null,
    invoice: r.invoice?.invoiceNumber ?? null, receipt: r.payment?.receiptNumber ?? null,
    student: r.student?.user ? `${r.student.user.firstName} ${r.student.user.lastName}` : null,
    by: r.createdBy ? `${r.createdBy.firstName} ${r.createdBy.lastName}` : null,
  }));
  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});
