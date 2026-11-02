import mongoose from "mongoose";

// Drivers and bus minders (the adult who looks after the children on board). Many won't have a login,
// so they're records, not users.
const transportStaffSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: ["driver", "minder"], default: "driver" },
    phone: { type: String, required: true, trim: true },
    licenceNumber: { type: String, trim: true, maxlength: 40 }, // drivers
    licenceExpiry: Date,
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

export default mongoose.model("TransportStaff", transportStaffSchema);
