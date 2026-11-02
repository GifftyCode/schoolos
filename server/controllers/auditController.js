import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function filterFrom(q) {
  const f = {};
  if (["change", "access", "auth"].includes(q.kind)) f.kind = q.kind;
  if (["ok", "denied", "failed"].includes(q.outcome)) f.outcome = q.outcome;
  if (typeof q.category === "string" && /^[a-z-]{1,40}$/.test(q.category)) f.category = q.category;
  if (mongoose.isValidObjectId(q.actor)) f.actor = q.actor;
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  if ((from && !isNaN(from)) || (to && !isNaN(to))) {
    f.createdAt = {};
    if (from && !isNaN(from)) f.createdAt.$gte = from;
    if (to && !isNaN(to)) f.createdAt.$lte = new Date(to.getTime() + (q.to.length <= 10 ? 86_399_999 : 0));
  }
  if (typeof q.q === "string" && q.q.trim()) {
    const re = new RegExp(escapeRe(q.q.trim().slice(0, 80)), "i");
    f.$or = [{ actorName: re }, { action: re }, { detail: re }];
  }
  return f;
}

const out = (e) => ({ id: String(e._id), at: e.createdAt, actorId: e.actor ? String(e.actor) : null, actorName: e.actorName || "", actorRole: e.actorRole || "", kind: e.kind, category: e.category, action: e.action, method: e.method || "", targetId: e.targetId || "", outcome: e.outcome, status: e.status, ip: e.ip || "", userAgent: e.userAgent || "", detail: e.detail || "" });

export const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 30, 100);
  const f = filterFrom(req.query);
  const [items, total, categories] = await Promise.all([
    AuditLog.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit),
    AuditLog.countDocuments(f),
    AuditLog.distinct("category"),
  ]);
  res.json({ success: true, data: { ...paginatedResponse({ items: items.map(out), total, page, limit }), categories: categories.sort() } });
});

// A CSV cell that starts with = + - @ would run as a formula in Excel; prefix it.
const cell = (v) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const exportCsv = asyncHandler(async (req, res) => {
  const rows = await AuditLog.find(filterFrom(req.query)).sort({ createdAt: -1 }).limit(20_000);
  const head = ["When", "Who", "Role", "Kind", "Area", "Action", "Outcome", "Status", "IP address", "Detail"];
  const lines = [head.join(",")].concat(rows.map((e) => [e.createdAt.toISOString(), e.actorName, e.actorRole, e.kind, e.category, e.action, e.outcome, e.status, e.ip, e.detail].map(cell).join(",")));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="audit-trail.csv"');
  res.send(`${String.fromCharCode(0xfeff)}${lines.join("\n")}\n`);
});

/** A person's own recent sign-ins, so they can spot one that isn't theirs. */
export const mine = asyncHandler(async (req, res) => {
  const items = await AuditLog.find({ actor: req.user._id, kind: "auth" }).sort({ createdAt: -1 }).limit(15);
  res.json({ success: true, data: { items: items.map(out) } });
});
