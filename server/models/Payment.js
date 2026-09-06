import mongoose from "mongoose";

// No payment gateway is integrated yet (Stripe/Paystack still "planned" —
// same honesty-scoped decision as the Admissions application fee). Finance
// staff record payments manually, same as confirming an offline bank
// transfer. This is real bookkeeping, not a simulated checkout.
const paymentSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, unique: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: ["cash", "bank_transfer", "card", "cheque", "other"], default: "cash" },
    reference: { type: String, trim: true },
    notes: { type: String, trim: true },
    paidAt: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

paymentSchema.index({ student: 1, paidAt: -1 });
paymentSchema.index({ invoice: 1 });

export default mongoose.model("Payment", paymentSchema);
