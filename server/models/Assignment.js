import mongoose from "mongoose";

const assignmentSchema = new mongoose.Schema(
  {
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    // The teacher who owns this assignment — must be the subject teacher
    // for this class+subject at creation time (enforced in the controller).
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    title: { type: String, required: true, trim: true },
    instructions: { type: String, required: true, trim: true },
    // No file storage service is wired up yet (Cloudinary/S3 — see
    // PROJECT_STATE.md), so resources are a link rather than an upload.
    // Real file attachments can replace/extend this once that module exists.
    resourceUrl: { type: String, trim: true },

    // Worksheets and reference material. `fileKey` is a private storage key, never sent to clients.
    attachments: {
      type: [{ fileName: { type: String, required: true }, mimeType: String, size: Number, fileKey: { type: String, required: true, select: false } }],
      default: [],
      validate: { validator: (v) => v.length <= 5, message: "At most 5 attachments" },
    },

    dueDate: { type: Date, required: true },
    maxScore: { type: Number, default: 100, min: 1 },
    allowLateSubmission: { type: Boolean, default: true },
  },
  { timestamps: true }
);

assignmentSchema.index({ class: 1, dueDate: -1 });
assignmentSchema.index({ teacher: 1, dueDate: -1 });

export default mongoose.model("Assignment", assignmentSchema);
