import mongoose from "mongoose";

const resultSchema = new mongoose.Schema(
  {
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: "Assessment", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    score: { type: Number, required: true, min: 0 },
    comment: { type: String, trim: true },
    gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    gradedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

resultSchema.index({ assessment: 1, student: 1 }, { unique: true });
resultSchema.index({ student: 1 });

export default mongoose.model("Result", resultSchema);
