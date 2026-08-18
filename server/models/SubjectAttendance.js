import mongoose from "mongoose";

// Separate from Attendance (the daily class-teacher register). This tracks
// whether a student attended a SPECIFIC SUBJECT on a given day, marked by
// that subject's own teacher — lets a discrepancy show up (present on the
// daily register, absent from a subject = likely skipped that class) even
// without a full period-by-period timetable.
const subjectAttendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    date: { type: Date, required: true }, // midnight UTC — see utils/normalizeDate.js
    status: { type: String, enum: ["present", "absent", "late", "excused"], required: true },
    remarks: { type: String, trim: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

subjectAttendanceSchema.index({ student: 1, subject: 1, date: 1 }, { unique: true });
subjectAttendanceSchema.index({ class: 1, subject: 1, date: 1 });
subjectAttendanceSchema.index({ student: 1, date: 1 }); // for discrepancy lookups against the daily register

export default mongoose.model("SubjectAttendance", subjectAttendanceSchema);
