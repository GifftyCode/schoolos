import mongoose from "mongoose";

// A kind of consumable the school keeps in stores: exercise books, chalk, cleaning supplies, uniforms…
// Individually tracked things (laptops, projectors, furniture) are Assets instead.
const itemSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, unique: true }, // INV-0001
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, maxlength: 60 },
    unit: { type: String, trim: true, default: "pieces", maxlength: 20 },
    location: { type: String, trim: true, maxlength: 80 }, // "Main store, shelf B"
    quantity: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    /** What it cost the last time it was bought (school currency), used to value the stock. */
    unitCost: { type: Number, default: 0, min: 0 },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", default: null },
    notes: { type: String, trim: true, maxlength: 300 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

itemSchema.index({ name: 1 });
itemSchema.index({ category: 1, name: 1 });

export default mongoose.model("InventoryItem", itemSchema);
