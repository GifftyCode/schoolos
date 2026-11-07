import mongoose from "mongoose";

// Deliberately lightweight: subject grades and attendance are computed live
// from Results/Attendance each time a report card is requested (see
// reportCardController.getReportCard), never duplicated/cached here. This
// document only holds the parts a human actually writes — comments,
// conduct — plus the publish gate that controls when a parent/student can
// see it (spec: "Publishing results should make them available to the
// appropriate student/parent").
function signSchema() {
  return new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, name: String, title: String, at: { type: Date, default: Date.now }, contentHash: { type: String, required: true } }, { _id: false });
}

const reportCardSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },
    termLabel: { type: String, required: true },

    classTeacherComment: { type: String, trim: true },
    principalComment: { type: String, trim: true },
    conduct: { type: String, trim: true },

    /**
     * Who has signed this card. Each signature records a fingerprint of the card's content when it was signed, so if
     * marks or comments change afterwards the signature stops counting until it is signed again.
     */
    signatures: {
      type: new mongoose.Schema(
        {
          classTeacher: { type: signSchema(), default: undefined },
          principal: { type: signSchema(), default: undefined },
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    /** Printed on the card so anyone can check it is genuine. Created the first time the card is signed. */
    verifyCode: { type: String, index: { unique: true, sparse: true } },

    published: { type: Boolean, default: false },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

reportCardSchema.index({ student: 1, academicYearId: 1, termId: 1 }, { unique: true });

export default mongoose.model("ReportCard", reportCardSchema);
