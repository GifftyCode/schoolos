import mongoose from "mongoose";

// Deliberately lightweight: subject grades and attendance are computed live
// from Results/Attendance each time a report card is requested (see
// reportCardController.getReportCard), never duplicated/cached here. This
// document only holds the parts a human actually writes — comments,
// conduct — plus the publish gate that controls when a parent/student can
// see it (spec: "Publishing results should make them available to the
// appropriate student/parent").
const reportCardSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termLabel: { type: String, required: true },

    classTeacherComment: { type: String, trim: true },
    principalComment: { type: String, trim: true },
    conduct: { type: String, trim: true },

    published: { type: Boolean, default: false },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

reportCardSchema.index({ student: 1, academicYearId: 1, termId: 1 }, { unique: true });

export default mongoose.model("ReportCard", reportCardSchema);
