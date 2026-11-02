import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    house: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingHouse", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    beds: { type: Number, required: true, min: 1, max: 40 },
    status: { type: String, enum: ["active", "maintenance"], default: "active" },
  },
  { timestamps: true }
);

roomSchema.index({ house: 1, name: 1 }, { unique: true });

export default mongoose.model("BoardingRoom", roomSchema);
