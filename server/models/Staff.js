import mongoose from "mongoose";
import { accountNumberHint, isValidAccountNumber } from "../utils/bankAccount.js";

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

    // Pay details used by payroll. Visible only to the person themselves, HR and administrators.
    payroll: {
      bankName: { type: String, trim: true, maxlength: 80 },
      accountNumber: { type: String, trim: true, validate: { validator: (v) => !v || isValidAccountNumber(v), message: () => accountNumberHint() } }, // 10 digits in Nigeria (NUBAN), more flexible elsewhere
      accountName: { type: String, trim: true, maxlength: 120 },
      pfa: { type: String, trim: true, maxlength: 80 }, // pension fund administrator
      rsaPin: { type: String, trim: true, maxlength: 20 },
      tin: { type: String, trim: true, maxlength: 20 }, // tax identification number
      /** Contributes to the National Housing Fund (2.5% of basic). */
      nhf: { type: Boolean, default: false },
    },

    // Subjects/classes a teacher is assigned to are populated once the
    // Academics module (Feature 5) exists — left as an empty array reference
    // now so that module doesn't need a migration later.
    subjectsTaught: [{ type: mongoose.Schema.Types.ObjectId, ref: "Subject" }],
  },
  { timestamps: true }
);

export default mongoose.model("Staff", staffSchema);
