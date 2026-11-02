import mongoose from "mongoose";

export const ASSET_STATUSES = ["in_use", "in_store", "under_repair", "lost", "disposed"];
export const CONDITIONS = ["new", "good", "fair", "poor"];

// A thing worth tracking one by one: it has a tag, a place, maybe a person, and a history.
const assetSchema = new mongoose.Schema(
  {
    tag: { type: String, required: true, unique: true }, // AST-0001, stuck on the item
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, maxlength: 60 },
    serialNumber: { type: String, trim: true, maxlength: 60 },
    status: { type: String, enum: ASSET_STATUSES, default: "in_store", index: true },
    condition: { type: String, enum: CONDITIONS, default: "good" },
    location: { type: String, trim: true, maxlength: 80 }, // room or store
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    purchaseDate: Date,
    purchasePrice: { type: Number, min: 0, default: 0 },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", default: null },
    warrantyExpiry: Date,
    notes: { type: String, trim: true, maxlength: 300 },
    /** What has happened to it, newest last. */
    history: {
      type: [new mongoose.Schema({ kind: { type: String, enum: ["created", "assigned", "moved", "status", "maintenance", "note"] }, note: String, cost: Number, by: mongoose.Schema.Types.ObjectId, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

assetSchema.index({ name: "text", tag: "text", serialNumber: "text" });
assetSchema.index({ assignedTo: 1 });

export default mongoose.model("Asset", assetSchema);
