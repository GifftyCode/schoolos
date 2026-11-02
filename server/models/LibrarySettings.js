import mongoose from "mongoose";

// How the library lends: one document, editable by the librarian.
const librarySettingsSchema = new mongoose.Schema(
  {
    studentLoanDays: { type: Number, default: 14, min: 1, max: 120 },
    staffLoanDays: { type: Number, default: 28, min: 1, max: 365 },
    studentMaxLoans: { type: Number, default: 3, min: 1, max: 50 },
    staffMaxLoans: { type: Number, default: 10, min: 1, max: 100 },
    maxRenewals: { type: Number, default: 2, min: 0, max: 10 },
    finePerDay: { type: Number, default: 50, min: 0 }, // in the school's currency
    maxOverdueFine: { type: Number, default: 5000, min: 0 }, // one overdue fine never grows past this
    blockAboveFine: { type: Number, default: 500, min: 0 }, // unpaid fines above this stop further borrowing
    dueSoonDays: { type: Number, default: 2, min: 0, max: 14 },
  },
  { timestamps: true }
);

librarySettingsSchema.statics.current = async function () {
  return (await this.findOne()) ?? (await this.create({}));
};

export default mongoose.model("LibrarySettings", librarySettingsSchema);
