import mongoose from "mongoose";

// One Staff profile per staff-role User (teacher, admin, accountant, etc).
// Kept separate from User so employment-specific fields don't bloat the
// auth model, and so future modules (Leave, HR documents) attach here.
const staffSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    staffId: { type: String, required: true, unique: true, index: true }, // e.g. STF-0001
    department: { type: String, trim: true },
    jobTitle: { type: String, trim: true },
    employmentType: {
      type: String,
      enum: ["full_time", "part_time", "contract"],
      default: "full_time",
    },
    dateJoined: { type: Date, default: Date.now },
    status: { type: String, enum: ["active", "on_leave", "inactive"], default: "active" },

    // Subjects/classes a teacher is assigned to are populated once the
    // Academics module (Feature 5) exists — left as an empty array reference
    // now so that module doesn't need a migration later.
    subjectsTaught: [{ type: mongoose.Schema.Types.ObjectId, ref: "Subject" }],
  },
  { timestamps: true }
);

export default mongoose.model("Staff", staffSchema);
