import mongoose from "mongoose";

// A boarding house (dormitory block). House parents are the staff who look after it day to day:
// they run roll calls, decide exeats and log visitors for their own house only.
const houseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    gender: { type: String, enum: ["boys", "girls", "mixed"], default: "mixed" },
    houseParents: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },
    phone: { type: String, trim: true, maxlength: 30 }, // the house's own number families can ring
    notes: { type: String, trim: true, maxlength: 300 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("BoardingHouse", houseSchema);
