import mongoose from "mongoose";

const pair = (a, b) => ({ [a]: { type: String, trim: true, maxlength: 200 }, [b]: { type: String, trim: true, maxlength: 600 }, _id: false });

// The words on the public website. One document; anything left empty falls back to sensible defaults in services/site.js,
// so the site looks finished from the first day and the school only changes what it wants to.
const siteContentSchema = new mongoose.Schema(
  {
    hero: { image: { type: mongoose.Schema.Types.ObjectId, ref: "SiteImage", default: null }, eyebrow: { type: String, trim: true, maxlength: 80 }, headline: { type: String, trim: true, maxlength: 120 }, subline: { type: String, trim: true, maxlength: 300 } },
    stats: { type: [pair("value", "label")], default: undefined, validate: { validator: (v) => v.length <= 4, message: "At most 4 figures" } },
    about: { story: { type: String, trim: true, maxlength: 4000 }, values: { type: [pair("title", "text")], default: undefined } },
    programmes: { type: [pair("title", "text")], default: undefined, validate: { validator: (v) => v.length <= 8, message: "At most 8 programmes" } },
    admissions: { intro: { type: String, trim: true, maxlength: 3000 }, steps: { type: [pair("title", "text")], default: undefined }, requirements: { type: [{ type: String, trim: true, maxlength: 200 }], default: undefined } },
    contact: { address: { type: String, trim: true, maxlength: 300 }, phone: { type: String, trim: true, maxlength: 40 }, email: { type: String, trim: true, maxlength: 120 }, hours: { type: String, trim: true, maxlength: 200 } },
    social: { facebook: { type: String, trim: true, maxlength: 200 }, instagram: { type: String, trim: true, maxlength: 200 }, x: { type: String, trim: true, maxlength: 200 }, youtube: { type: String, trim: true, maxlength: 200 } },
    seo: { title: { type: String, trim: true, maxlength: 70 }, description: { type: String, trim: true, maxlength: 170 } },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

siteContentSchema.statics.getContent = async function getContent() {
  return (await this.findOne()) ?? (await this.create({}));
};

export default mongoose.model("SiteContent", siteContentSchema);
