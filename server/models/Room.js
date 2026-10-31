import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true }, // "Science Lab 1"
    type: {
      type: String,
      enum: ["classroom", "laboratory", "hall", "library", "gym", "studio", "other"],
      default: "classroom",
    },
    capacity: { type: Number, min: 1, default: null },
    status: { type: String, enum: ["active", "archived"], default: "active" },
  },
  { timestamps: true }
);

export default mongoose.model("Room", roomSchema);
