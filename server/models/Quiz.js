import mongoose from "mongoose";

const optionSchema = new mongoose.Schema({ text: { type: String, required: true, trim: true, maxlength: 300 } });

const questionSchema = new mongoose.Schema({
  type: { type: String, enum: ["single", "multiple", "true_false", "short"], required: true },
  text: { type: String, required: true, trim: true, maxlength: 1500 },
  points: { type: Number, default: 1, min: 1, max: 100 },
  options: { type: [optionSchema], default: [] },
  /** Ids of the right option(s). Never sent to a student before the quiz's result rules allow it. */
  correct: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  /** Short answer: the answers that count as right (compared ignoring case, accents and extra spaces). */
  accepted: { type: [String], default: [] },
});

/** An online quiz or exam, marked automatically. */
const quizSchema = new mongoose.Schema(
  {
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    instructions: { type: String, trim: true, maxlength: 2000, default: "" },
    kind: { type: String, enum: ["quiz", "exam"], default: "quiz" },
    status: { type: String, enum: ["draft", "published", "closed"], default: "draft", index: true },
    opensAt: { type: Date, default: null },
    closesAt: { type: Date, default: null },
    /** Minutes allowed once started. Null means untimed (until it closes). */
    timeLimitMinutes: { type: Number, default: null, min: 1, max: 360 },
    maxAttempts: { type: Number, default: 1, min: 1, max: 5 },
    shuffleQuestions: { type: Boolean, default: false },
    shuffleOptions: { type: Boolean, default: false },
    /** What a student sees after submitting: nothing yet, their score, or the score with the right answers. */
    showResults: { type: String, enum: ["none", "score", "full"], default: "score" },
    questions: { type: [questionSchema], default: [] },
    maxScore: { type: Number, default: 0 },
    publishedAt: Date,
    gradebook: { assessment: { type: mongoose.Schema.Types.ObjectId, ref: "Assessment" }, sentAt: Date },
  },
  { timestamps: true }
);

quizSchema.index({ teacher: 1, createdAt: -1 });
quizSchema.index({ class: 1, status: 1, opensAt: 1 });

export default mongoose.model("Quiz", quizSchema);
