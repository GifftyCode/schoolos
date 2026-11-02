import mongoose from "mongoose";

// Medicines and supplies kept in the sick bay.
const stockSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    unit: { type: String, trim: true, default: "tablets", maxlength: 20 },
    quantity: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    expiryDate: Date,
    batch: { type: String, trim: true, maxlength: 40 },
    notes: { type: String, trim: true, maxlength: 200 },
    /** Every change to the quantity, so the count can always be explained. */
    log: { type: [new mongoose.Schema({ delta: Number, reason: String, by: mongoose.Schema.Types.ObjectId, at: { type: Date, default: Date.now } }, { _id: false })], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model("ClinicStockItem", stockSchema);
