import mongoose from "mongoose";

//   waiting     in the queue for a copy
//   ready       a copy came back and is being held for them (they've been told)
//   fulfilled   they borrowed it
//   cancelled   they (or the librarian) cancelled
const reservationSchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["waiting", "ready", "fulfilled", "cancelled"], default: "waiting", index: true },
    readyAt: Date,
  },
  { timestamps: true }
);

reservationSchema.index({ book: 1, status: 1, createdAt: 1 });
// Nobody can queue twice for the same title.
reservationSchema.index({ book: 1, user: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["waiting", "ready"] } } });

export default mongoose.model("LibraryReservation", reservationSchema);
