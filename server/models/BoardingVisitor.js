import mongoose from "mongoose";

// A visitor to a boarder: signed in at the house, signed out when they leave.
const visitorSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    house: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingHouse", required: true },
    visitorName: { type: String, required: true, trim: true, maxlength: 100 },
    relationship: { type: String, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 30 },
    /** The visitor is a guardian or on the child's authorised list. */
    onList: { type: Boolean, default: false },
    notes: { type: String, trim: true, maxlength: 200 },
    arrivedAt: { type: Date, default: Date.now },
    leftAt: Date,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

visitorSchema.index({ house: 1, arrivedAt: -1 });
visitorSchema.index({ student: 1, arrivedAt: -1 });

export default mongoose.model("BoardingVisitor", visitorSchema);
