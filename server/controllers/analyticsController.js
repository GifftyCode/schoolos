import { asyncHandler } from "../utils/asyncHandler.js";
import { analyticsFor } from "../services/analytics.js";

export const get = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "private, max-age=30");
  res.json({ success: true, data: await analyticsFor(req.user, parseInt(req.query.days, 10)) });
});
