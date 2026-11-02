import mongoose from "mongoose";

const libraryFineSchema = new mongoose.Schema(
  {
    loan: { type: mongoose.Schema.Types.ObjectId, ref: "Loan", required: true },
    borrower: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: ["overdue", "damaged", "lost"], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, required: true },
    status: { type: String, enum: ["unpaid", "paid", "waived"], default: "unpaid", index: true },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolvedAt: Date,
    resolution: { type: String, trim: true, maxlength: 200 }, // payment note, or why it was waived
  },
  { timestamps: true }
);

libraryFineSchema.index({ borrower: 1, status: 1 });
// One fine per reason per loan, however many times the return is retried.
libraryFineSchema.index({ loan: 1, reason: 1 }, { unique: true });

export default mongoose.model("LibraryFine", libraryFineSchema);
