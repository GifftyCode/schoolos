import mongoose from "mongoose";

// One lesson in the weekly timetable of a term: this class has this subject,
// in this room, on this weekday and period.
//
// The teacher is deliberately NOT stored here. Who teaches a subject to a class
// lives in Class.subjects (one source of truth), so replacing a teacher
// mid-term updates the timetable automatically. Class and room double-booking
// are enforced by unique indexes; teacher double-booking is checked by
// the controller (and reported by /clashes if a reassignment creates one).
const entrySchema = new mongoose.Schema(
  {
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    dayOfWeek: { type: Number, required: true, min: 1, max: 5 },
    slot: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot", required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

entrySchema.index({ termId: 1, class: 1, dayOfWeek: 1, slot: 1 }, { unique: true, name: "clash_class" });
entrySchema.index(
  { termId: 1, room: 1, dayOfWeek: 1, slot: 1 },
  { unique: true, name: "clash_room", partialFilterExpression: { room: { $type: "objectId" } } }
);
entrySchema.index({ termId: 1, dayOfWeek: 1 });

export default mongoose.model("TimetableEntry", entrySchema);
