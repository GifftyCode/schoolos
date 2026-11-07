import mongoose from "mongoose";

// The outbox: every email or SMS waiting to go out (or already sent). A background
// worker claims pending rows, sends them, and retries failures with backoff, so a
// provider outage delays messages instead of losing them, and a slow provider never
// slows down the request that triggered them.
const deliverySchema = new mongoose.Schema(
  {
    notification: { type: mongoose.Schema.Types.ObjectId, ref: "Notification", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    channel: { type: String, enum: ["email", "sms", "whatsapp"], required: true },
    status: { type: String, enum: ["pending", "processing", "sent", "skipped", "failed"], default: "pending" },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    processingAt: { type: Date },
    sentAt: { type: Date },
    lastError: { type: String },
    // WhatsApp: the provider's message id (used to match delivery receipts) and when it reached and was read on the phone.
    providerId: { type: String },
    deliveredAt: { type: Date },
    readAt: { type: Date },

    // Snapshot of what to send, so the worker needs no further lookups.
    to: { type: String, required: true }, // email address, or SMS / WhatsApp number (digits)
    firstName: { type: String },
    /** The recipient's language when this was queued, so the email is written in it. */
    language: { type: String },
    subject: { type: String },
    body: { type: String, required: true },
    link: { type: String },
  },
  { timestamps: true }
);

deliverySchema.index({ status: 1, nextAttemptAt: 1 });
deliverySchema.index({ notification: 1 });
deliverySchema.index({ providerId: 1 }, { sparse: true });
deliverySchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 }); // keep three months of history

export default mongoose.model("Delivery", deliverySchema);
