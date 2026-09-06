import mongoose from "mongoose";

const feeItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Tuition", "Boarding", "Transport"...
    category: {
      type: String,
      enum: ["tuition", "boarding", "transport", "meals", "activity", "examination", "registration", "other"],
      default: "other",
    },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const feeStructureSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Year 9 Day - Term 1 2026/2027"

    // Same snapshot pattern as Class/Assessment — academic year/term live
    // as subdocuments inside SchoolSettings, can't be populate()'d.
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termLabel: { type: String, required: true },

    yearGroup: { type: String, required: true, trim: true },
    boardingStatus: { type: String, enum: ["day", "boarding", "both"], default: "both" },

    items: {
      type: [feeItemSchema],
      validate: { validator: (v) => v.length > 0, message: "At least one fee item is required" },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

feeStructureSchema.virtual("totalAmount").get(function () {
  return this.items.reduce((sum, i) => sum + i.amount, 0);
});

feeStructureSchema.index({ academicYearId: 1, termId: 1, yearGroup: 1 });

export default mongoose.model("FeeStructure", feeStructureSchema);
