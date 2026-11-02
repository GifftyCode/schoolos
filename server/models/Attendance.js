import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    date: { type: Date, required: true }, // always midnight UTC — see utils/normalizeDate.js
    status: { type: String, enum: ["present", "absent", "late", "excused"], required: true },
    remarks: { type: String, trim: true },
    // References User (not Staff) because whoever marks attendance might be
    // an admin without a Staff profile (e.g. the first admin, manually
    // promoted from a parent account) — no need to force a Staff lookup
    // just to record who marked it.
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

// One mark per student per day. A student only belongs to one class at a
// time (Student.class), so this is effectively "one mark per student per
// day" school-wide, not per-subject-period — matches a daily register model.
attendanceSchema.index({ student: 1, date: 1 }, { unique: true });
attendanceSchema.index({ class: 1, date: 1 });
attendanceSchema.index({ date: 1 }); // school-wide trends

export default mongoose.model("Attendance", attendanceSchema);
