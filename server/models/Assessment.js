import mongoose from "mongoose";

const assessmentSchema = new mongoose.Schema(
  {
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    // Academic year/term live as subdocuments inside SchoolSettings (see
    // models/SchoolSettings.js and models/Class.js for the same pattern) —
    // snapshot both id and label at creation time since they can't be
    // populate()'d and a later rename shouldn't rewrite history.
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termLabel: { type: String, required: true },

    name: { type: String, required: true, trim: true }, // "Mid-Term Exam"
    type: { type: String, enum: ["exam", "test", "coursework", "quiz"], default: "exam" },
    maxScore: { type: Number, default: 100, min: 1 },
    // Weight toward this subject's term average — doesn't need to sum to
    // 100 across a subject's assessments; the report card's weighted
    // average normalizes by whatever total weight actually has results
    // entered (see reportCardController.computeSubjectAverage).
    weight: { type: Number, default: 100, min: 0 },
    date: { type: Date, default: Date.now },

    // Results are private to staff until leadership approves them:
    //   open       teacher is entering marks
    //   submitted  teacher finished; waiting for moderation
    //   published  approved; now visible to students and parents
    status: { type: String, enum: ["open", "submitted", "published"], default: "open" },
    submittedAt: { type: Date, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    moderationNote: { type: String, trim: true, default: "" }, // why it was returned / unpublished
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

assessmentSchema.index({ class: 1, subject: 1, termId: 1 });
assessmentSchema.index({ teacher: 1, date: -1 });
assessmentSchema.index({ status: 1, termId: 1 });

export default mongoose.model("Assessment", assessmentSchema);
