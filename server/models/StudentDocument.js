import mongoose from "mongoose";

export const DOCUMENT_CATEGORIES = ["birth_certificate", "immunisation", "medical", "previous_school", "identification", "letter", "other"];

const studentDocumentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, enum: DOCUMENT_CATEGORIES, default: "other" },
    fileName: { type: String, required: true },
    mimeType: { type: String },
    size: { type: Number },
    // Opaque storage key (see services/storage.js). Never sent to the client.
    fileKey: { type: String, required: true, select: false },
    // Staff-only unless explicitly shared (e.g. a letter the family should be able to download).
    sharedWithFamily: { type: Boolean, default: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.model("StudentDocument", studentDocumentSchema);
