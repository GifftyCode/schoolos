import mongoose from "mongoose";
import { LEAVE_TYPES } from "../utils/leaveTypes.js";

// One document: how many working days of each kind of leave a staff member gets per calendar year.
const leavePolicySchema = new mongoose.Schema(
  { entitlements: { type: mongoose.Schema.Types.Mixed, default: {} } },
  { timestamps: true, minimize: false }
);

/** The policy with defaults filled in for anything HR hasn't changed. null means "no limit". */
leavePolicySchema.statics.resolved = async function () {
  const doc = await this.findOne();
  const saved = doc?.entitlements ?? {};
  return Object.fromEntries(
    Object.entries(LEAVE_TYPES).map(([id, t]) => [id, id in saved ? saved[id] : t.days])
  );
};

export default mongoose.model("LeavePolicy", leavePolicySchema);
