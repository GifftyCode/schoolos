import mongoose from "mongoose";

export const CATEGORIES = ["academic", "sports", "arts", "need", "sibling", "staff_child", "sponsored", "other"];
export const FEE_CATEGORIES = ["tuition", "boarding", "transport", "meals", "activity", "examination", "registration", "other"];

/**
 * A scholarship, bursary or fee concession for one student: "50% off tuition for 2026/2027".
 * It is applied to each invoice automatically when the invoice is issued, as a normal "scholarship" adjustment, so the
 * invoice, receipts, statements and the parent's notices all show it without special handling.
 */
const scholarshipSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 }, // "Academic Excellence Award"
    category: { type: String, enum: CATEGORIES, default: "other" },
    sponsor: { type: String, trim: true, maxlength: 120 }, // who pays for it, if anyone ("Old Boys Association")
    kind: { type: String, enum: ["percent", "fixed"], required: true },
    /** Percent (1–100) of the covered fees, or a fixed amount taken off each invoice. */
    value: { type: Number, required: true, min: 0.01 },
    /** Fee categories it covers (all of them if empty). A percentage is worked out on these items only. */
    covers: { type: [{ type: String, enum: FEE_CATEGORIES }], default: [] },
    /** The most it takes off any one invoice (useful for percentages). */
    capPerInvoice: { type: Number, default: null, min: 0.01 },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    /** Terms it applies to (every term of the year if empty). */
    termIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    status: { type: String, enum: ["active", "suspended", "ended"], default: "active", index: true },
    /** Conditions to keep it, e.g. "Keep an average of 70%". Checked at the review date. */
    conditions: { type: String, trim: true, maxlength: 400 },
    reviewDate: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 500 },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    /** Each invoice it has been applied to, so it is never applied twice. */
    applied: {
      type: [new mongoose.Schema({ invoice: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true }, amount: { type: Number, required: true }, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

scholarshipSchema.index({ student: 1, status: 1, academicYearId: 1 });
scholarshipSchema.index({ status: 1, reviewDate: 1 });

export default mongoose.model("Scholarship", scholarshipSchema);
