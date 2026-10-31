import mongoose from "mongoose";
import { CATEGORY_IDS } from "../utils/notificationCategories.js";

// One notification for one person. It is the event record: the in-app inbox shows the
// ones with `inApp` true, and email/SMS deliveries (see Delivery) point back at it.
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    category: { type: String, enum: CATEGORY_IDS, required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: "", maxlength: 2000 },
    /** In-app path to open, e.g. "/dashboard/fees". */
    link: { type: String, default: "" },
    inApp: { type: Boolean, default: true },
    readAt: { type: Date, default: null },
    /**
     * Makes a notification idempotent: the same event for the same person is only ever
     * created once, so re-saving a register or a reminder tick can't send duplicates.
     */
    dedupeKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ user: 1, inApp: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 3600 }); // keep six months

export default mongoose.model("Notification", notificationSchema);
