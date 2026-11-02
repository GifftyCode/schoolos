import mongoose from "mongoose";

// What a staff member is paid per MONTH, from a given date. Changing someone's pay adds a new record rather
// than editing the old one, so past payroll can always be explained and a raise is never retroactive by accident.
const compensationSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    effectiveFrom: { type: Date, required: true }, // first day of the month it starts applying
    basic: { type: Number, required: true, min: 0 },
    housing: { type: Number, default: 0, min: 0 },
    transport: { type: Number, default: 0, min: 0 },
    allowances: { type: [new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 60 }, amount: { type: Number, required: true, min: 0 } }, { _id: false })], default: [] },
    /** Rent the person pays per year, for the tax rent relief (they should be able to prove it). */
    annualRent: { type: Number, default: 0, min: 0 },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

compensationSchema.index({ staff: 1, effectiveFrom: -1 });

export default mongoose.model("Compensation", compensationSchema);
