import mongoose from "mongoose";

export const SESSIONS = ["morning", "evening", "lights_out"];

const entrySchema = new mongoose.Schema(
  { student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true }, status: { type: String, enum: ["pending", "present", "absent", "exeat"], default: "pending" }, at: Date },
  { _id: false }
);

// One roll call for one house: who is where at morning check, evening prep, or lights out.
const rollSchema = new mongoose.Schema(
  {
    house: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingHouse", required: true },
    date: { type: Date, required: true },
    session: { type: String, enum: SESSIONS, required: true },
    status: { type: String, enum: ["in_progress", "completed"], default: "in_progress" },
    entries: [entrySchema],
    takenBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    completedAt: Date,
  },
  { timestamps: true }
);

rollSchema.index({ house: 1, date: 1, session: 1 }, { unique: true });

export default mongoose.model("BoardingRoll", rollSchema);
