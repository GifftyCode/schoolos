import mongoose from "mongoose";

/** A person's handwritten signature as a small transparent PNG, used to sign report cards. One per person. */
const signatureSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    image: { type: Buffer, required: true, select: false },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { timestamps: true }
);

export default mongoose.model("Signature", signatureSchema);
