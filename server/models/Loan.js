import mongoose from "mongoose";

const loanSchema = new mongoose.Schema(
  {
    copy: { type: mongoose.Schema.Types.ObjectId, ref: "BookCopy", required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    borrower: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    issuedAt: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true }, // midnight UTC
    renewals: { type: Number, default: 0 },
    returnedAt: { type: Date, default: null },
    returnedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    outcome: { type: String, enum: ["returned", "damaged", "lost"] },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

loanSchema.index({ borrower: 1, returnedAt: 1 });
loanSchema.index({ returnedAt: 1, dueDate: 1 });
// A copy can only be out on one loan at a time: the database enforces it, not just the code.
loanSchema.index({ copy: 1 }, { unique: true, partialFilterExpression: { returnedAt: null } });

export default mongoose.model("Loan", loanSchema);
