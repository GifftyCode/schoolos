import mongoose from "mongoose";

//   available   on the shelf
//   on_loan     with a borrower
//   damaged     back, but needs repair before anyone can borrow it
//   lost        gone
//   withdrawn   taken out of circulation on purpose
export const COPY_STATUSES = ["available", "on_loan", "damaged", "lost", "withdrawn"];

const bookCopySchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true, index: true },
    /** The accession number printed on the book's label and scanned at the desk, e.g. LIB-000123. */
    barcode: { type: String, required: true, unique: true },
    status: { type: String, enum: COPY_STATUSES, default: "available", index: true },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

export default mongoose.model("BookCopy", bookCopySchema);
