import mongoose from "mongoose";

// A title in the catalogue. The physical objects people borrow are BookCopy documents.
const bookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    authors: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
    isbn: { type: String, trim: true, maxlength: 20 },
    publisher: { type: String, trim: true, maxlength: 120 },
    year: { type: Number, min: 1000, max: 2200 },
    category: { type: String, trim: true, maxlength: 60 }, // e.g. "Fiction", "Mathematics"
    language: { type: String, trim: true, default: "English", maxlength: 40 },
    shelf: { type: String, trim: true, maxlength: 40 }, // where it lives, e.g. "B3"
    description: { type: String, trim: true, maxlength: 1500 },
    /** What a lost copy costs to replace (school currency). */
    price: { type: Number, min: 0, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

bookSchema.index({ title: "text", authors: "text", isbn: "text", category: "text" });
bookSchema.index({ category: 1, title: 1 });

export default mongoose.model("Book", bookSchema);
