import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    note: { type: String, trim: true, maxlength: 300 },
    bookedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const slotSchema = new mongoose.Schema(
  { start: { type: String, required: true }, end: { type: String, required: true }, booking: { type: bookingSchema, default: null } },
  { _id: false }
);

/** A block of time when a teacher is available to meet parents, cut into equal slots they can book. */
const meetingSessionSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, trim: true, maxlength: 120, default: "Parent-teacher meetings" },
    date: { type: Date, required: true }, // midnight UTC of the school day
    startTime: { type: String, required: true }, // HH:MM
    endTime: { type: String, required: true },
    slotMinutes: { type: Number, required: true, min: 5, max: 60 },
    mode: { type: String, enum: ["in_person", "online"], default: "in_person" },
    location: { type: String, trim: true, maxlength: 120 },
    onlineLink: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: ["open", "cancelled"], default: "open", index: true },
    slots: { type: [slotSchema], default: [] },
  },
  { timestamps: true }
);

meetingSessionSchema.index({ date: 1, status: 1 });
meetingSessionSchema.index({ teacher: 1, date: 1 });

export default mongoose.model("MeetingSession", meetingSessionSchema);
