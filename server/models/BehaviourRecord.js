import mongoose from "mongoose";

export const BEHAVIOUR_KINDS = ["merit", "concern", "sanction"];
export const BEHAVIOUR_CATEGORIES = ["academic", "conduct", "punctuality", "uniform", "leadership", "kindness", "safety", "other"];

// A merit, concern or sanction on a student's record. `points` is stored signed
// (merit +, concern/sanction −) so a running total is a plain sum.
const behaviourSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    kind: { type: String, enum: BEHAVIOUR_KINDS, required: true },
    category: { type: String, enum: BEHAVIOUR_CATEGORIES, default: "other" },
    points: { type: Number, default: 0, min: -20, max: 20 },
    description: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
    date: { type: Date, required: true },
    // Staff-only notes (e.g. safeguarding context) never reach students or parents.
    staffOnly: { type: Boolean, default: false },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

behaviourSchema.index({ student: 1, date: -1 });

export default mongoose.model("BehaviourRecord", behaviourSchema);
