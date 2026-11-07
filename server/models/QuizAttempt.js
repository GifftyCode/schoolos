import mongoose from "mongoose";

const answerSchema = new mongoose.Schema(
  {
    question: { type: mongoose.Schema.Types.ObjectId, required: true },
    selected: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    text: { type: String, trim: true, maxlength: 500 },
    /** Points awarded. Set when the attempt is marked; a teacher may change it. */
    awarded: { type: Number, default: 0, min: 0 },
    overridden: { type: Boolean, default: false },
  },
  { _id: false }
);

const quizAttemptSchema = new mongoose.Schema(
  {
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    number: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["in_progress", "submitted"], default: "in_progress" },
    startedAt: { type: Date, default: Date.now },
    /** The latest moment answers are accepted (time limit or closing time, whichever is first). Null = open-ended. */
    deadline: { type: Date, default: null },
    submittedAt: Date,
    /** True if time ran out and the server submitted what had been saved. */
    timedOut: { type: Boolean, default: false },
    /** Seed so the question order a student sees stays the same if they reload. */
    seed: { type: Number, required: true },
    answers: { type: [answerSchema], default: [] },
    score: { type: Number, default: 0 },
    maxScore: { type: Number, default: 0 },
  },
  { timestamps: true }
);

quizAttemptSchema.index({ quiz: 1, student: 1, number: 1 }, { unique: true });
quizAttemptSchema.index({ student: 1, status: 1 });

export default mongoose.model("QuizAttempt", quizAttemptSchema);
