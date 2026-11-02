import mongoose from "mongoose";

const immunisationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    vaccine: { type: String, required: true, trim: true, maxlength: 80 }, // "Measles", "Typhoid", "HPV"
    dose: { type: String, trim: true, maxlength: 20 }, // "1", "booster"
    dateGiven: { type: Date, required: true },
    batch: { type: String, trim: true, maxlength: 40 },
    notes: { type: String, trim: true, maxlength: 200 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

immunisationSchema.index({ student: 1, dateGiven: -1 });

export default mongoose.model("Immunisation", immunisationSchema);
