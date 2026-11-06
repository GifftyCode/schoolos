import mongoose from "mongoose";

export const NEWS_KINDS = ["news", "event", "achievement"];

const newsSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    kind: { type: String, enum: NEWS_KINDS, default: "news" },
    summary: { type: String, required: true, trim: true, maxlength: 240 },
    /** Plain text with light formatting (see services/richText.js). Never raw HTML. */
    body: { type: String, required: true, trim: true, maxlength: 12000 },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    publishedAt: Date,
    /** For events: when it takes place. */
    eventDate: Date,
    /** Optional picture shown on the post and its card. */
    cover: { type: mongoose.Schema.Types.ObjectId, ref: "SiteImage", default: null },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

newsSchema.index({ status: 1, publishedAt: -1 });

export default mongoose.model("NewsPost", newsSchema);
