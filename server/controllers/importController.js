import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { toCsv } from "../utils/csv.js";
import { commit, MAX_ROWS, preview, TEMPLATES } from "../services/importer.js";

const kindOf = (req) => { if (!TEMPLATES[req.params.kind]) throw ApiError.notFound("Unknown import type"); return req.params.kind; };
const fileOf = (req) => { if (!req.file) throw ApiError.badRequest("Choose a .csv file to upload."); return req.file.buffer; };

export const template = asyncHandler(async (req, res) => {
  const t = TEMPLATES[kindOf(req)];
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${req.params.kind}-import-template.csv"`);
  res.send(toCsv([t.header, ...t.example]));
});

export const previewImport = asyncHandler(async (req, res) => {
  const p = await preview(kindOf(req), fileOf(req));
  // The parsed values stay on the server; the screen only needs what to show.
  res.json({ success: true, data: { ...p, maxRows: MAX_ROWS, rows: p.rows.map(({ data, ...r }) => r) } }); // eslint-disable-line no-unused-vars
});

export const commitImport = asyncHandler(async (req, res) => {
  const r = await commit(kindOf(req), fileOf(req), { offset: Number(req.body?.offset), limit: Number(req.body?.limit) });
  res.set("Cache-Control", "no-store"); // contains one-time passwords
  res.status(r.created.length ? 201 : 200).json({ success: true, message: `${r.created.length} added`, data: r });
});
