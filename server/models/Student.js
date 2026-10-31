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

    // Sensitive personal data (NDPR): shown only to the roles listed in
    // utils/studentProfileAccess.js, and editable by the school office and guardians.
    health: {
      bloodGroup: { type: String, enum: ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], default: "" },
      genotype: { type: String, enum: ["", "AA", "AS", "AC", "SS", "SC"], default: "" }, // routinely recorded in Nigeria
      conditions: { type: String, trim: true, maxlength: 500 },
      medications: { type: String, trim: true, maxlength: 500 },
      dietaryNotes: { type: String, trim: true, maxlength: 300 },
      doctorName: { type: String, trim: true, maxlength: 100 },
      doctorPhone: { type: String, trim: true, maxlength: 30 },
      updatedAt: { type: Date },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    },
    // People other than guardians who may collect the student from school.
    authorisedPickup: {
      type: [{ name: { type: String, trim: true, required: true, maxlength: 100 }, relationship: { type: String, trim: true, maxlength: 60 }, phone: { type: String, trim: true, maxlength: 30 }, _id: false }],
      default: [],
      validate: { validator: (v) => v.length <= 6, message: "At most 6 authorised pick-up people" },
    },
    emergencyContactName: { type: String, trim: true },
    emergencyContactPhone: { type: String, trim: true },
  },
  { timestamps: true }
);

studentSchema.index({ status: 1, yearGroup: 1 });

export default mongoose.model("Student", studentSchema);
