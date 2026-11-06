import mongoose from "mongoose";
import { env } from "../config/env.js";

// Deliberately a singleton: exactly one document ever exists (enforced by
// always using SchoolSettings.getSettings() below rather than .find()/.create()
// directly). Academic years/terms live here as subdocuments because nearly
// every other module (attendance, invoices, results) needs to stamp records
// with "which year/term" and there should be exactly one place that defines
// what those are and which one is currently active.
const termSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // e.g. "Term 1"
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
  },
  { _id: true }
);

const academicYearSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true }, // e.g. "2026/2027"
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isCurrent: { type: Boolean, default: false },
    terms: [termSchema],
  },
  { _id: true }
);

const schoolSettingsSchema = new mongoose.Schema(
  {
    schoolName: { type: String, required: true, trim: true },
    shortName: { type: String, trim: true }, // used in student IDs etc.
    logoUrl: { type: String },
    address: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true },

    currency: { type: String, default: () => env.DEFAULT_CURRENCY }, // ISO 4217 code, never hardcode symbols elsewhere
    timezone: { type: String, default: () => env.DEFAULT_TIMEZONE },

    // Used to auto-generate a student's login email when the admin doesn't
    // type one in at enrollment (many secondary-school students don't have
    // a personal email yet — see PROJECT_STATE.md "Feature 2 patch").
    studentEmailDomain: { type: String, default: "students.school.local", trim: true },

    // Manually collected until a payment gateway is integrated (see
    // PROJECT_STATE.md) — admissions staff record when this has been paid,
    // similar to recording an offline bank transfer.
    admissionsApplicationFee: { type: Number, default: 0, min: 0 },

    academicYears: [academicYearSchema],

    // Grading system is configurable (spec §19/§49: "do not hardcode grading
    // logic"). Bands are evaluated in order; first match wins.
    gradingBands: {
      type: [
        {
          grade: { type: String, required: true }, // "A", "B", etc.
          minScore: { type: Number, required: true },
          maxScore: { type: Number, required: true },
          remark: { type: String },
        },
      ],
      default: [
        { grade: "A", minScore: 75, maxScore: 100, remark: "Excellent" },
        { grade: "B", minScore: 65, maxScore: 74, remark: "Very Good" },
        { grade: "C", minScore: 55, maxScore: 64, remark: "Good" },
        { grade: "D", minScore: 45, maxScore: 54, remark: "Fair" },
        { grade: "F", minScore: 0, maxScore: 44, remark: "Fail" },
      ],
    },

    attendanceRules: {
      lateAfterMinutes: { type: Number, default: 15 },
    },
  },
  { timestamps: true }
);

schoolSettingsSchema.statics.getSettings = async function getSettings() {
  let settings = await this.findOne();
  if (!settings) {
    settings = await this.create({
      schoolName: process.env.SCHOOL_NAME || "Ivory Hall International School",
      currency: process.env.DEFAULT_CURRENCY || "NGN",
    });
  }
  return settings;
};

schoolSettingsSchema.methods.getCurrentAcademicYear = function getCurrentAcademicYear() {
  return this.academicYears.find((y) => y.isCurrent) || null;
};

export default mongoose.model("SchoolSettings", schoolSettingsSchema);
