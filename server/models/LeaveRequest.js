import mongoose from "mongoose";
import { LEAVE_TYPE_IDS } from "../utils/leaveTypes.js";

const leaveRequestSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: LEAVE_TYPE_IDS, required: true },
    startDate: { type: Date, required: true }, // midnight UTC
    endDate: { type: Date, required: true }, // inclusive
    /** The working days this covers, as yyyy-mm-dd. Stored so balances never change if holidays are edited later. */
    days: { type: [String], default: [] },
    reason: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending", index: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: Date,
    decisionNote: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

leaveRequestSchema.index({ staff: 1, startDate: 1 });
leaveRequestSchema.index({ status: 1, startDate: 1, endDate: 1 });

export default mongoose.model("LeaveRequest", leaveRequestSchema);
