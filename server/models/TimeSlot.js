import mongoose from "mongoose";

// The school's bell schedule: one set of periods shared by every class.
const timeSlotSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Period 1", "Break", "Lunch"
    kind: { type: String, enum: ["lesson", "break", "lunch", "assembly"], default: "lesson" },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ }, // "08:00"
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  },
  { timestamps: true }
);

timeSlotSchema.index({ startTime: 1 }, { unique: true });

export default mongoose.model("TimeSlot", timeSlotSchema);
