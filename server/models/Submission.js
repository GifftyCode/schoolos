import mongoose from "mongoose";

const submissionSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: "Assignment", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },

    // Same reasoning as Assignment.resourceUrl — no file upload service yet,
    // students submit text and/or a link.
    content: { type: String, trim: true },
    resourceUrl: { type: String, trim: true },

    // Uploaded work (photos of handwritten answers, documents, slides…).
    files: {
      type: [{ fileName: { type: String, required: true }, mimeType: String, size: Number, fileKey: { type: String, required: true, select: false } }],
      default: [],
      validate: { validator: (v) => v.length <= 5, message: "At most 5 files" },
    },

    submittedAt: { type: Date, default: Date.now },
    isLate: { type: Boolean, default: false },

    score: { type: Number, default: null },
    feedback: { type: String, trim: true },
    gradedAt: { type: Date, default: null },
    gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// One submission per student per assignment — resubmission overwrites
// (allowed only before grading, enforced in the controller) rather than
// creating duplicate rows.
submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });

export default mongoose.model("Submission", submissionSchema);
