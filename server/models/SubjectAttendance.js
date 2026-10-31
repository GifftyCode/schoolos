import mongoose from "mongoose";

// Separate from Attendance (the daily class-teacher register). This tracks
// whether a student attended a SPECIFIC LESSON, marked by whoever taught it —
// so a discrepancy shows up (present on the daily register, absent from a
// lesson = skipped that class).
//
// `slot` is the timetable period. It is null on older records, which were
// marked per subject per day before the timetable existed; those stay valid.
const subjectAttendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    slot: { type: mongoose.Schema.Types.ObjectId, ref: "TimeSlot", default: null },
    date: { type: Date, required: true }, // midnight UTC — see utils/normalizeDate.js
    status: { type: String, enum: ["present", "absent", "late", "excused"], required: true },
    remarks: { type: String, trim: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

// One mark per student per lesson. A subject that meets in two periods on one
// day (double lesson, or twice) gets two records. Legacy rows have slot null.
subjectAttendanceSchema.index({ student: 1, subject: 1, date: 1, slot: 1 }, { unique: true });
subjectAttendanceSchema.index({ class: 1, subject: 1, date: 1, slot: 1 });
subjectAttendanceSchema.index({ date: 1, slot: 1, class: 1 }); // "which lessons were marked today"
subjectAttendanceSchema.index({ student: 1, date: 1 }); // for discrepancy lookups against the daily register

export default mongoose.model("SubjectAttendance", subjectAttendanceSchema);
