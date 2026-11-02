import mongoose from "mongoose";

// Payments are either recorded by finance staff (cash, transfers, cheques) or created by the
// system when Paystack confirms a card/bank payment a parent made online (method "paystack").
const paymentSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, unique: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: ["cash", "bank_transfer", "card", "cheque", "other", "paystack"], default: "cash" },
    reference: { type: String, trim: true },
    /** Set only for online payments: the gateway reference, unique so one charge can never be recorded twice. */
    gatewayReference: { type: String, trim: true },
    notes: { type: String, trim: true },
    /** Total handed back so far across all refunds; can never exceed `amount`. */
    refundedAmount: { type: Number, default: 0, min: 0 },
    paidAt: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

paymentSchema.index({ student: 1, paidAt: -1 });
paymentSchema.index({ invoice: 1 });
paymentSchema.index({ paidAt: -1 }); // revenue by month
paymentSchema.index({ gatewayReference: 1 }, { unique: true, sparse: true });

export default mongoose.model("Payment", paymentSchema);
