import mongoose from "mongoose";

// One attempt by a parent to pay (part of) an invoice online. The Payment (receipt) is only created
// once Paystack confirms the money was taken, so abandoned attempts never touch the books.
//
//   pending    created, waiting for the parent to finish at Paystack
//   processing claimed by whoever is confirming it right now (webhook or return page), so only one does
//   paid       confirmed and recorded against the invoice
//   failed     Paystack says it failed or was abandoned
//   review     money was taken but couldn't be applied cleanly; finance must look (see `review`)
const onlinePaymentSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    payer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 0.01 }, // major unit (naira)
    currency: { type: String, required: true },
    status: { type: String, enum: ["pending", "processing", "paid", "failed", "review"], default: "pending", index: true },
    review: { type: String, enum: ["amount_mismatch", "invoice_cancelled", "overpaid"] },
    reviewNote: String,
    resolvedAt: Date,
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    authorizationUrl: String,
    channel: String, // card, bank, ussd, bank_transfer…
    gatewayMessage: String,
    /** What Paystack says it took, when that differs from what we expected (major unit). */
    gatewayAmount: Number,
    /** Money held at Paystack with no receipt (flagged payments) has been refunded. */
    refunded: { type: Boolean, default: false },
    processingAt: Date,
    paidAt: Date,
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment" },
  },
  { timestamps: true }
);

onlinePaymentSchema.index({ invoice: 1, createdAt: -1 });
onlinePaymentSchema.index({ status: 1, review: 1, createdAt: -1 });

export default mongoose.model("OnlinePayment", onlinePaymentSchema);
