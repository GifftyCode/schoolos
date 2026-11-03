import mongoose from "mongoose";

// Kept apart from User so a person's choices never travel with the profile objects
// that staff lists and rosters return.
const preferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    // { [category]: { inApp?: boolean, email?: boolean, sms?: boolean } } — only overrides are stored.
    prefs: { type: mongoose.Schema.Types.Mixed, default: {} },
    // WhatsApp needs the person's own opt-in. `number` is the normalised number they agreed to be messaged on (also how
    // a "STOP" reply is matched back to them); `optedOutAt` records a withdrawal.
    whatsapp: {
      consentAt: { type: Date },
      number: { type: String },
      optedOutAt: { type: Date },
    },
  },
  { timestamps: true, minimize: false }
);

preferenceSchema.index({ "whatsapp.number": 1 }, { sparse: true });

export default mongoose.model("NotificationPreference", preferenceSchema);
