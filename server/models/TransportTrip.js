import mongoose from "mongoose";

//   pending   not recorded yet
//   boarded   on the bus (morning: picked up; afternoon: left school)
//   absent    wasn't at the stop (morning) / isn't travelling today (afternoon)
//   dropped   afternoon only: got off at their stop
const entrySchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    stopName: String,
    stopOrder: Number,
    status: { type: String, enum: ["pending", "boarded", "absent", "dropped"], default: "pending" },
    at: Date,
  },
  { _id: false }
);

// One run of a route: the morning pick-up or the afternoon drop-off, on one day.
const tripSchema = new mongoose.Schema(
  {
    route: { type: mongoose.Schema.Types.ObjectId, ref: "TransportRoute", required: true },
    date: { type: Date, required: true },
    direction: { type: String, enum: ["morning", "afternoon"], required: true },
    status: { type: String, enum: ["in_progress", "completed"], default: "in_progress" },
    entries: [entrySchema],
    startedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    startedAt: { type: Date, default: Date.now },
    completedAt: Date,
  },
  { timestamps: true }
);

tripSchema.index({ route: 1, date: 1, direction: 1 }, { unique: true });
tripSchema.index({ "entries.student": 1, date: -1 });

export default mongoose.model("TransportTrip", tripSchema);
