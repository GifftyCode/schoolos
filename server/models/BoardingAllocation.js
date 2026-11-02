import mongoose from "mongoose";

// A boarder's bed. The database itself guarantees that a student has one bed and a bed has one student.
const allocationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    house: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingHouse", required: true, index: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "BoardingRoom", required: true, index: true },
    bed: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["active", "ended"], default: "active" },
    startedAt: { type: Date, default: Date.now },
    endedAt: Date,
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

allocationSchema.index({ student: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
allocationSchema.index({ room: 1, bed: 1 }, { unique: true, partialFilterExpression: { status: "active" } });

export default mongoose.model("BoardingAllocation", allocationSchema);
