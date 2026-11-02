import mongoose from "mongoose";

// Money handed back to a payer. Either against a recorded Payment (the usual case) or, for money Paystack took that
// never became a receipt, against the OnlinePayment attempt itself.
//
//   processed   done (a manual refund is processed the moment it is recorded)
//   processing  sent to Paystack, waiting for the bank
//   failed      Paystack could not return it; the books were put back as they were
const refundSchema = new mongoose.Schema(
  {
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment" },
    onlinePayment: { type: mongoose.Schema.Types.ObjectId, ref: "OnlinePayment" },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student" },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    method: { type: String, enum: ["manual", "paystack"], required: true },
    status: { type: String, enum: ["processed", "processing", "failed"], required: true, index: true },
    /** The Paystack transaction reference the refund was made against. */
    gatewayTransaction: String,
    gatewayRefundId: String,
    failureNote: String,
    processedAt: Date,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

refundSchema.index({ gatewayTransaction: 1, status: 1 });
refundSchema.index({ createdAt: -1 });

export default mongoose.model("Refund", refundSchema);
