import mongoose from "mongoose";

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Mathematics"
    code: { type: String, required: true, unique: true, uppercase: true, trim: true }, // "MTH"
    department: { type: String, trim: true }, // "Sciences", "Humanities"...
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("Subject", subjectSchema);
