import mongoose from "mongoose";

// A student's seat on a route, at a stop.
const assignmentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    route: { type: mongoose.Schema.Types.ObjectId, ref: "TransportRoute", required: true, index: true },
    stop: { type: mongoose.Schema.Types.ObjectId, required: true }, // the route's stop subdocument id
    direction: { type: String, enum: ["both", "morning", "afternoon"], default: "both" },
    status: { type: String, enum: ["active", "ended"], default: "active" },
    startedAt: { type: Date, default: Date.now },
    endedAt: Date,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// A student is on one route at a time: the database enforces it.
assignmentSchema.index({ student: 1 }, { unique: true, partialFilterExpression: { status: "active" } });

export default mongoose.model("TransportAssignment", assignmentSchema);
