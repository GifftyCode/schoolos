import mongoose from "mongoose";

export const OUTCOMES = ["returned_to_class", "rested", "sent_home", "referred", "emergency"];

// One visit to the sick bay. Medical records are never deleted: mistakes are corrected (within a day, with the
// correction recorded), and the original medication/stock entries are never changed after the fact.
const visitSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    visitedAt: { type: Date, default: Date.now },
    complaint: { type: String, required: true, trim: true, maxlength: 200 },
    symptoms: { type: String, trim: true, maxlength: 500 },
    temperature: { type: Number, min: 30, max: 45 }, // °C
    pulse: { type: Number, min: 20, max: 250 },
    assessment: { type: String, trim: true, maxlength: 500 },
    treatment: { type: String, trim: true, maxlength: 500 },
    medications: {
      type: [new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 80 }, dose: { type: String, trim: true, maxlength: 60 }, stockItem: { type: mongoose.Schema.Types.ObjectId, ref: "ClinicStockItem" }, quantity: { type: Number, min: 0 } }, { _id: false })],
      default: [],
    },
    outcome: { type: String, enum: OUTCOMES, required: true },
    notes: { type: String, trim: true, maxlength: 500 },
    followUpDate: Date,
    parentNotifiedAt: Date,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    editedAt: Date,
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

visitSchema.index({ student: 1, visitedAt: -1 });
visitSchema.index({ visitedAt: -1 });

export default mongoose.model("ClinicVisit", visitSchema);
