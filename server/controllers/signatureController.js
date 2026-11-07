import Signature from "../models/Signature.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { saveSignature } from "../services/reportSigning.js";

// GET /api/signatures/me
export const mine = asyncHandler(async (req, res) => {
  const s = await Signature.findOne({ user: req.user._id });
  res.json({ success: true, data: { has: Boolean(s), width: s?.width ?? null, height: s?.height ?? null, updatedAt: s?.updatedAt ?? null } });
});

// GET /api/signatures/me/image   (only ever your own)
export const myImage = asyncHandler(async (req, res) => {
  const s = await Signature.findOne({ user: req.user._id }).select("+image");
  if (!s) throw ApiError.notFound("No signature saved yet");
  res.set({ "Content-Type": "image/png", "Cache-Control": "private, no-store" });
  res.send(s.image);
});

// PUT /api/signatures/me   { image: "data:image/png;base64,..." }
export const save = asyncHandler(async (req, res) => {
  await saveSignature(req.user, req.body.image);
  res.json({ success: true, message: "Signature saved" });
});

// DELETE /api/signatures/me
export const remove = asyncHandler(async (req, res) => {
  await Signature.deleteOne({ user: req.user._id });
  res.json({ success: true, message: "Signature removed" });
});
