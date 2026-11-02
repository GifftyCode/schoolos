import mongoose from "mongoose";

const line = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Snapshots, so a payslip never changes if the person's details do later.
    name: String,
    staffId: String,
    jobTitle: String,
    department: String,
    tin: String,
    pfa: String,
    rsaPin: String,
    bank: { name: String, accountNumber: String, accountName: String },
    nhf: Boolean,

    basic: Number, housing: Number, transport: Number,
    allowances: [{ _id: false, name: String, amount: Number }],
    extraEarnings: Number,
    gross: Number,
    unpaidDays: { type: Number, default: 0 },
    unpaidLeave: Number,
    pension: Number,
    nhfAmount: Number,
    paye: Number,
    otherDeductions: Number,
    deductions: Number,
    net: Number,
    employerPension: Number,
    annualTaxable: Number,
    adjustments: [{ _id: false, label: { type: String, trim: true, maxlength: 80 }, amount: Number }],
  },
  { _id: false }
);

//   draft     being prepared: lines can be recalculated and adjusted
//   approved  locked; staff can see their payslips; waiting to be paid
//   paid      money has gone out
const payrollRunSchema = new mongoose.Schema(
  {
    period: { type: String, required: true, unique: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    status: { type: String, enum: ["draft", "approved", "paid"], default: "draft", index: true },
    workingDays: Number,
    lines: [line],
    skipped: [{ _id: false, staff: mongoose.Schema.Types.ObjectId, name: String, reason: String }],
    totals: { gross: Number, deductions: Number, net: Number, paye: Number, pension: Number, employerPension: Number, headcount: Number },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    paidAt: Date,
    paymentReference: { type: String, trim: true, maxlength: 80 },
  },
  { timestamps: true }
);

payrollRunSchema.index({ "lines.staff": 1, status: 1 });

export default mongoose.model("PayrollRun", payrollRunSchema);
