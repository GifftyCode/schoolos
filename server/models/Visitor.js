import mongoose from "mongoose";

export const PURPOSES = ["meeting", "collect_student", "delivery", "contractor", "interview", "official", "other"];

/** One visit to the school: expected in advance, or signed in at the gate, and signed out when they leave. */
const visitorSchema = new mongoose.Schema(
  {
    badge: { type: String, index: true }, // V-0042, printed or written on the visitor's pass
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 30 },
    organisation: { type: String, trim: true, maxlength: 120 },
    purpose: { type: String, enum: PURPOSES, required: true },
    /** The member of staff they are here to see. */
    host: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    /** Set when someone comes to collect a student. */
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null, index: true },
    /** Whether the person was picked from the student's authorised list (guardians and named collectors). */
    collectorVerified: { type: Boolean, default: null },
    collectorRelationship: { type: String, trim: true, maxlength: 60 },
    vehiclePlate: { type: String, trim: true, uppercase: true, maxlength: 20 },
    idType: { type: String, enum: ["none", "national_id", "passport", "drivers_licence", "staff_card", "other"], default: "none" },
    idLast4: { type: String, trim: true, maxlength: 4 }, // never the whole number
    notes: { type: String, trim: true, maxlength: 400 },
    status: { type: String, enum: ["expected", "on_site", "left", "denied", "cancelled"], required: true, index: true },
    expectedAt: { type: Date, default: null, index: true },
    checkedInAt: { type: Date, default: null, index: true },
    checkedOutAt: { type: Date, default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    preRegisteredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    deniedReason: { type: String, trim: true, maxlength: 300 },
    /** True once the personal details have been removed under the retention rule. */
    anonymised: { type: Boolean, default: false },
  },
  { timestamps: true }
);

visitorSchema.index({ status: 1, checkedInAt: -1 });
visitorSchema.index({ status: 1, expectedAt: 1 });

export default mongoose.model("Visitor", visitorSchema);
