import mongoose from "mongoose";

// Cover for one lesson on one specific date; the base timetable is untouched.
const substitutionSchema = new mongoose.Schema(
  {
    entry: { type: mongoose.Schema.Types.ObjectId, ref: "TimetableEntry", required: true },
    date: { type: Date, required: true }, // midnight UTC
    substitute: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    reason: { type: String, trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

substitutionSchema.index({ entry: 1, date: 1 }, { unique: true });
substitutionSchema.index({ date: 1, substitute: 1 });

export default mongoose.model("Substitution", substitutionSchema);
