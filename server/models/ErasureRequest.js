import mongoose from "mongoose";

// A request to erase a person's identity from the school's records (NDPA right to erasure).
// Erasure here means anonymising: legal records (fees, results, clinic) stay, without the name attached.
const erasureSchema = new mongoose.Schema(
  {
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    /** Kept so the record still makes sense after the subject's name is gone. */
    subjectName: { type: String, required: true },
    subjectRole: { type: String, required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestedByName: { type: String, required: true },
    reason: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ["pending", "completed", "declined", "cancelled"], default: "pending" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedByName: String,
    decidedAt: Date,
    decisionNote: { type: String, trim: true, maxlength: 500 },
    /** What was erased and what had to be kept (and why), written when completed. */
    outcome: { erased: [String], kept: [{ what: String, why: String, _id: false }] },
  },
  { timestamps: true }
);

erasureSchema.index({ status: 1, createdAt: -1 });
erasureSchema.index({ requestedBy: 1, createdAt: -1 });
// One open request per person.
erasureSchema.index({ subject: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });

export default mongoose.model("ErasureRequest", erasureSchema);
