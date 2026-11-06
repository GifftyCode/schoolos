import mongoose from "mongoose";
import { emit } from "../utils/domainEvents.js";
import { env } from "../config/env.js";

// Sensible defaults; admissions staff tick these off as physically/digitally
// received. No file storage service is wired up yet (see PROJECT_STATE.md),
// so this is a checklist, not an upload.
export const DEFAULT_REQUIRED_DOCUMENTS = [
  "Birth Certificate", "Previous School Report", "Passport Photograph", "Immunization Record",
];

const timelineEntrySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String, trim: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    // Two-sided confirmation, mirroring a real front-office process: the
    // parent can say "I've provided this" as a real action (not just a
    // passive list), and staff independently verify actual receipt. The
    // decision gate (see admissionsController.recordDecision) checks
    // verifiedByStaff, not the parent's self-report, as the source of truth.
    submittedByParent: { type: Boolean, default: false },
    verifiedByStaff: { type: Boolean, default: false },
    // Real uploaded file (local disk storage — see server/middleware/upload.js
    // and PROJECT_STATE.md for the "move to S3/Cloudinary before production
    // deploy" note). filePath is a server-internal path, never sent to the
    // client directly — files are only ever served through the authenticated
    // download endpoint, not a public static route, since these can be
    // sensitive documents (birth certificates, medical records).
    fileName: { type: String, default: null }, // original filename, shown to users
    filePath: { type: String, default: null, select: false },
    fileSize: { type: Number, default: null },
    uploadedAt: { type: Date, default: null },
  },
  { _id: false }
);

const APPLICATION_STATUSES = [
  "draft", "submitted", "under_review", "documents_required",
  "interview_scheduled", "assessment_scheduled",
  "accepted", "waitlisted", "rejected", "withdrawn", "enrolled",
];

const applicationSchema = new mongoose.Schema(
  {
    applicant: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // the parent

    studentFirstName: { type: String, required: true, trim: true },
    studentLastName: { type: String, required: true, trim: true },
    dateOfBirth: { type: Date, required: true },
    gender: { type: String, enum: ["male", "female"], required: true },
    nationality: { type: String, trim: true },

    yearGroupApplyingFor: { type: String, required: true, trim: true },
    boardingPreference: { type: String, enum: ["day", "boarding"], default: "day" },

    previousSchool: {
      name: { type: String, trim: true },
      lastYearGroup: { type: String, trim: true },
      address: { type: String, trim: true },
    },
    medicalInfo: {
      allergies: { type: String, trim: true },
      conditions: { type: String, trim: true },
      emergencyContactName: { type: String, trim: true },
      emergencyContactPhone: { type: String, trim: true },
    },

    documentsChecklist: {
      type: [documentItemSchema],
      default: () => DEFAULT_REQUIRED_DOCUMENTS.map((name) => ({ name, submittedByParent: false, verifiedByStaff: false })),
    },

    applicationFee: {
      amount: { type: Number, default: 0 },
      currency: { type: String, default: () => env.DEFAULT_CURRENCY },
      status: { type: String, enum: ["unpaid", "waived", "paid"], default: "unpaid" },
      paidAt: { type: Date, default: null },
      markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    },

    status: { type: String, enum: APPLICATION_STATUSES, default: "draft", index: true },
    submittedAt: { type: Date, default: null },

    interview: {
      scheduledAt: { type: Date },
      location: { type: String, trim: true },
      notes: { type: String, trim: true },
      completed: { type: Boolean, default: false },
      outcome: { type: String, trim: true }, // interviewer's notes after it happened
    },
    assessment: {
      scheduledAt: { type: Date },
      notes: { type: String, trim: true },
      score: { type: Number, default: null },
      passMark: { type: Number, default: null }, // set when scheduling; score >= passMark = pass
      completed: { type: Boolean, default: false },
    },

    decision: {
      outcome: { type: String, enum: ["accepted", "waitlisted", "rejected"] },
      notes: { type: String, trim: true },
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      decidedAt: { type: Date },
    },
    offerResponse: {
      accepted: { type: Boolean, default: null },
      respondedAt: { type: Date, default: null },
    },

    enrolledStudent: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },

    timeline: [timelineEntrySchema],
  },
  { timestamps: true }
);

applicationSchema.index({ applicant: 1, createdAt: -1 });

// Tell the rest of the system when the status changes, however it came to change.
applicationSchema.pre("save", function rememberStatusChange(next) {
  this.$locals.statusChanged = this.isModified("status") && !this.isNew;
  next();
});
applicationSchema.post("save", async function announceStatusChange(doc) {
  // Inside a transaction the change isn't visible to subscribers until it commits; the code
  // that owns the transaction announces the change afterwards (see utils/enrollApplicant.js).
  if (doc.$locals.statusChanged && !doc.$session()) await emit("application.status", { applicationId: doc._id, status: doc.status });
});

applicationSchema.methods.pushTimeline = function pushTimeline(status, note, userId) {
  this.timeline.push({ status, note, changedBy: userId, changedAt: new Date() });
};

export { APPLICATION_STATUSES };
export default mongoose.model("Application", applicationSchema);
