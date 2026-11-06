import mongoose from "mongoose";

const variant = { mime: { type: String, required: true }, size: { type: Number, required: true }, data: { type: Buffer, required: true, select: false } };

// A photo for the public website. The browser prepares two sizes (a full one and a small one) before uploading, and
// they're stored here and served from /media with a very long cache. Public by design: only upload what you'd print.
const siteImageSchema = new mongoose.Schema(
  {
    alt: { type: String, required: true, trim: true, maxlength: 160 }, // what the picture shows, for screen readers and search
    caption: { type: String, trim: true, maxlength: 200 },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    full: variant,
    thumb: { ...variant, width: Number, height: Number },
    gallery: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

siteImageSchema.index({ gallery: 1, order: 1, createdAt: -1 });

export default mongoose.model("SiteImage", siteImageSchema);
