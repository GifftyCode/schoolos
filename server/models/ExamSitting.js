import mongoose from "mongoose";

// When and where an exam (an Assessment) is sat. Class, subject and term come
// from the assessment, so they can never disagree with it.
const examSittingSchema = new mongoose.Schema(
  {
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: "Assessment", required: true, unique: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, required: true },

    date: { type: Date, required: true }, // midnight UTC
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    invigilators: [{ type: mongoose.Schema.Types.ObjectId, ref: "Staff" }],
    notes: { type: String, trim: true, maxlength: 500 },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

examSittingSchema.index({ date: 1, class: 1 });
examSittingSchema.index({ date: 1, room: 1 });
examSittingSchema.index({ invigilators: 1, date: 1 });

export default mongoose.model("ExamSitting", examSittingSchema);
