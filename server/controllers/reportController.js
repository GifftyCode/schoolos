import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { toCsv } from "../utils/csv.js";
import { findReport, reportsFor } from "../services/reports.js";

export const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { reports: reportsFor(req.user).map(({ id, title, description, filters }) => ({ id, title, description, filters })) } });
});

export const download = asyncHandler(async (req, res) => {
  const report = findReport(req.params.id);
  if (!report) throw ApiError.notFound("Report not found");
  if (!report.roles.includes(req.user.role)) throw ApiError.forbidden("Your role can't download this report");
  // Only the filters the report declares, as plain strings; anything else is ignored.
  const f = {};
  for (const def of report.filters) {
    const v = req.query[def.key];
    f[def.key] = typeof v === "string" ? v.trim().slice(0, 60) : def.default ?? "";
  }
  const { head, body } = await report.build(f);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${report.id}-${stamp}.csv"`);
  res.setHeader("Cache-Control", "no-store"); // personal data
  res.send(toCsv([head, ...body]));
});
