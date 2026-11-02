import mongoose from "mongoose";

//   received   bought or donated: stock goes up
//   issued     given out to a person or department: stock goes down
//   returned   handed back: stock goes up
//   adjusted   a stocktake correction, damage or loss, with a reason (up or down)
export const MOVEMENT_TYPES = ["received", "issued", "returned", "adjusted"];

// The permanent record of every change to a stock count, so any number can be explained.
const movementSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem", required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    delta: { type: Number, required: true }, // + in, - out
    balanceAfter: { type: Number, required: true },
    reason: { type: String, trim: true, maxlength: 160 },
    reference: { type: String, trim: true, maxlength: 60 }, // delivery note, invoice number
    to: { type: String, trim: true, maxlength: 100 }, // who or where it went
    unitCost: Number,
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
    requisition: { type: mongoose.Schema.Types.ObjectId, ref: "Requisition" },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

movementSchema.index({ item: 1, at: -1 });
movementSchema.index({ at: -1 });

export default mongoose.model("StockMovement", movementSchema);
