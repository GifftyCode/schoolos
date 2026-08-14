import mongoose from "mongoose";

// A class's subject list pairs each subject with the teacher who takes it
// for THIS class — the same Subject (e.g. "Mathematics") can have a
// different teacher in different classes.
const classSubjectSchema = new mongoose.Schema(
  {
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
  },
  { _id: false }
);

const classSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Year 9 Gold"
    yearGroup: { type: String, required: true, trim: true }, // "Year 9"

    // Academic years live as subdocuments inside the SchoolSettings singleton
    // (see models/SchoolSettings.js) rather than their own collection, so
    // there's nothing to populate() here — we store the subdocument's _id
    // for reference plus a denormalized label snapshot for display, which
    // stays correct even if the year is later renamed.
    academicYearId: { type: mongoose.Schema.Types.ObjectId, required: true },
    academicYearLabel: { type: String, required: true },

    classTeacher: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
    subjects: [classSubjectSchema],

    capacity: { type: Number, default: null },
    status: { type: String, enum: ["active", "archived"], default: "active" },
  },
  { timestamps: true }
);

classSchema.index({ academicYearId: 1, yearGroup: 1 });

export default mongoose.model("Class", classSchema);
