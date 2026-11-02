import mongoose from "mongoose";
import { ALL_ROLES } from "../utils/roles.js";

export const PRIORITIES = ["normal", "urgent"];
export const ANNOUNCEMENT_STATUSES = ["draft", "published", "archived"];

// A notice from the school to a chosen audience.
//
// Audience works like calendar events: empty `audienceRoles` = every role, empty `classes` = every
// class; both set = must match both. The audience is locked once published, because people have
// already been told. A draft is only visible to the leaders who manage announcements.
const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    priority: { type: String, enum: PRIORITIES, default: "normal" },
    status: { type: String, enum: ANNOUNCEMENT_STATUSES, default: "draft" },

    audienceRoles: { type: [{ type: String, enum: ALL_ROLES }], default: [] },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: "Class" }],

    /** Hidden from readers after this moment (managers still see it). */
    expiresAt: { type: Date, default: null },

    /** When it appears in the feed: written time for a draft, sent time once published. */
    sortAt: { type: Date, default: Date.now },
    publishedAt: Date,
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    archivedAt: Date,

    /** Snapshot from the moment of publishing, so the figures never drift with later changes. */
    delivery: {
      audience: { type: Number, default: 0 },
      inApp: { type: Number, default: 0 },
      emails: { type: Number, default: 0 },
      sms: { type: Number, default: 0 },
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

announcementSchema.index({ status: 1, sortAt: -1 });

export default mongoose.model("Announcement", announcementSchema);
