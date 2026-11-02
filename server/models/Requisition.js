import mongoose from "mongoose";

//   pending    asked for, waiting for the storekeeper
//   issued     the storekeeper gave out what they could (quantities in `issued`)
//   rejected   turned down, with a reason
//   cancelled  withdrawn by the requester before it was dealt with
const requisitionSchema = new mongoose.Schema(
  {
    requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: {
      type: [new mongoose.Schema({ item: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem", required: true }, name: String, unit: String, quantity: { type: Number, required: true, min: 0.001 }, issued: { type: Number, default: 0, min: 0 } }, { _id: false })],
      validate: { validator: (v) => v.length > 0, message: "Ask for at least one item" },
    },
    purpose: { type: String, trim: true, maxlength: 200 },
    status: { type: String, enum: ["pending", "issued", "rejected", "cancelled"], default: "pending", index: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: Date,
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

requisitionSchema.index({ requester: 1, createdAt: -1 });

export default mongoose.model("Requisition", requisitionSchema);
