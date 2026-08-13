import mongoose from "mongoose";

const guardianLinkSchema = new mongoose.Schema(
  {
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    relationship: { type: String, trim: true, default: "Parent" }, // "Mother", "Father", "Guardian"
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false }
);

const studentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    studentId: { type: String, required: true, unique: true, index: true }, // e.g. STU-0001

    dateOfBirth: { type: Date, required: true },
    gender: { type: String, enum: ["male", "female"], required: true },
    nationality: { type: String, trim: true },

    guardians: {
      type: [guardianLinkSchema],
      validate: {
        validator: (arr) => arr.length > 0,
        message: "A student must have at least one guardian",
      },
    },

    // Class assignment happens once the Academics module (next feature) exists.
    // yearGroup is free text for now so admissions/enrollment isn't blocked on it.
    yearGroup: { type: String, trim: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", default: null },

    boardingStatus: { type: String, enum: ["day", "boarding"], default: "day" },
    admissionDate: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ["active", "inactive", "graduated", "withdrawn"],
      default: "active",
    },

    // Medical/emergency basics — expanded in the dedicated Health module later.
    allergies: { type: String, trim: true },
    emergencyContactName: { type: String, trim: true },
    emergencyContactPhone: { type: String, trim: true },
  },
  { timestamps: true }
);

studentSchema.index({ status: 1, yearGroup: 1 });

export default mongoose.model("Student", studentSchema);
