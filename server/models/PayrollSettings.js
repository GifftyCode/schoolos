import mongoose from "mongoose";

// The statutory figures payroll uses. They live in the database, not the code, because they change
// (Nigeria's tax rules were overhauled for 2026) and the school's accountant must be able to confirm and
// correct them. The defaults below follow the Nigeria Tax Act 2025 as I understand it: CONFIRM THEM.
export const DEFAULT_PAYROLL_SETTINGS = {
  // Annual taxable income bands: `upTo` is the top of each band (null = no upper limit), `rate` is a percentage.
  bands: [
    { upTo: 800_000, rate: 0 },
    { upTo: 3_000_000, rate: 15 },
    { upTo: 12_000_000, rate: 18 },
    { upTo: 25_000_000, rate: 21 },
    { upTo: 50_000_000, rate: 23 },
    { upTo: null, rate: 25 },
  ],
  pensionEmployeeRate: 8, // % of basic + housing + transport
  pensionEmployerRate: 10,
  nhfRate: 2.5, // % of basic, for staff who contribute
  rentReliefRate: 20, // % of annual rent paid...
  rentReliefCap: 500_000, // ...up to this much per year, deducted before tax
};

const bandSchema = new mongoose.Schema({ upTo: { type: Number, default: null, min: 0 }, rate: { type: Number, required: true, min: 0, max: 100 } }, { _id: false });

const payrollSettingsSchema = new mongoose.Schema(
  {
    bands: { type: [bandSchema], default: () => DEFAULT_PAYROLL_SETTINGS.bands },
    pensionEmployeeRate: { type: Number, default: DEFAULT_PAYROLL_SETTINGS.pensionEmployeeRate, min: 0, max: 100 },
    pensionEmployerRate: { type: Number, default: DEFAULT_PAYROLL_SETTINGS.pensionEmployerRate, min: 0, max: 100 },
    nhfRate: { type: Number, default: DEFAULT_PAYROLL_SETTINGS.nhfRate, min: 0, max: 100 },
    rentReliefRate: { type: Number, default: DEFAULT_PAYROLL_SETTINGS.rentReliefRate, min: 0, max: 100 },
    rentReliefCap: { type: Number, default: DEFAULT_PAYROLL_SETTINGS.rentReliefCap, min: 0 },
    /** Set once someone with authority has checked the figures against current law. */
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    confirmedAt: Date,
  },
  { timestamps: true }
);

payrollSettingsSchema.statics.current = async function () {
  return (await this.findOne()) ?? (await this.create({}));
};

export default mongoose.model("PayrollSettings", payrollSettingsSchema);
