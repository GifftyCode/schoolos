import mongoose from "mongoose";

export const EXEAT_TYPES = ["weekend", "medical", "family_emergency", "holiday", "day_out"];

//   pending     asked for
//   approved    the house parent said yes
//   rejected    said no
//   cancelled   withdrawn before the child left
//   out         the child has left school
//   returned    the child is back
// "Overdue" isn't stored: it's an exeat that is `out` past its `returnBy`.
const exeatSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    house: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingHouse", required: true, index: true },
    type: { type: String, enum: EXEAT_TYPES, default: "weekend" },
    reason: { type: String, trim: true, maxlength: 300 },
    destination: { type: String, trim: true, maxlength: 160 },
    leaveAt: { type: Date, required: true },
    returnBy: { type: Date, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected", "cancelled", "out", "returned"], default: "pending", index: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: Date,
    decisionNote: { type: String, trim: true, maxlength: 200 },
    // Who the child actually left with, and who checked them out.
    collectedBy: { name: String, relationship: String, phone: String, onList: Boolean },
    outAt: Date,
    outBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    returnedAt: Date,
    returnedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

exeatSchema.index({ student: 1, status: 1 });
exeatSchema.index({ status: 1, returnBy: 1 });

export default mongoose.model("Exeat", exeatSchema);
