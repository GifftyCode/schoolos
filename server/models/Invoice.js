import mongoose from "mongoose";

const invoiceItemSchema = new mongoose.Schema(
  { name: { type: String, required: true }, category: { type: String, default: "other" }, amount: { type: Number, required: true, min: 0 } },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    feeStructure: { type: mongoose.Schema.Types.ObjectId, ref: "FeeStructure", default: null },

    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termLabel: { type: String, required: true },

    items: {
      type: [invoiceItemSchema],
      validate: { validator: (v) => v.length > 0, message: "At least one item is required" },
    },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true },

    /** Every discount, scholarship or waiver applied after the invoice was issued, with who approved it and why. */
    adjustments: {
      type: [new mongoose.Schema(
        {
          kind: { type: String, enum: ["discount", "scholarship", "waiver"], default: "discount" },
          amount: { type: Number, required: true, min: 0.01 },
          reason: { type: String, required: true, trim: true, maxlength: 300 },
          by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
          at: { type: Date, default: Date.now },
        },
        { _id: false }
      )],
      default: [],
    },

    /** An agreed way to pay in parts. Only the schedule is stored: what is paid and due is worked out from `amountPaid`. */
    plan: {
      type: new mongoose.Schema(
        {
          installments: {
            type: [new mongoose.Schema({ label: { type: String, trim: true, maxlength: 60 }, amount: { type: Number, required: true, min: 0.01 }, dueDate: { type: Date, required: true } }, { _id: false })],
            default: [],
          },
          /** The invoice's own due date before the plan, restored if the plan is removed. */
          originalDueDate: Date,
          setBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          setAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: undefined,
    },

    totalAmount: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },

    dueDate: { type: Date, required: true },
    status: { type: String, enum: ["unpaid", "partially_paid", "paid", "overdue", "cancelled"], default: "unpaid" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

invoiceSchema.virtual("balance").get(function () {
  return Math.max(Math.round((this.totalAmount - this.amountPaid) * 100) / 100, 0);
});

invoiceSchema.index({ student: 1, createdAt: -1 });
invoiceSchema.index({ status: 1, dueDate: 1 });
invoiceSchema.index({ termId: 1, status: 1 }); // collection by term

export default mongoose.model("Invoice", invoiceSchema);
