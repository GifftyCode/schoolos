import mongoose from "mongoose";

// Kept apart from User so a person's choices never travel with the profile objects
// that staff lists and rosters return.
const preferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    // { [category]: { inApp?: boolean, email?: boolean, sms?: boolean } } — only overrides are stored.
    prefs: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

export default mongoose.model("NotificationPreference", preferenceSchema);
