import mongoose from "mongoose";
import Enquiry from "../models/Enquiry.js";
import NewsPost from "../models/NewsPost.js";
import SiteContent from "../models/SiteContent.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { clearSiteCache, loadSite } from "../services/site.js";
import { slugify } from "../services/richText.js";

const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const postOut = (p) => ({ id: sid(p), title: p.title, slug: p.slug, kind: p.kind, summary: p.summary, body: p.body, status: p.status, publishedAt: p.publishedAt || null, eventDate: p.eventDate || null, updatedAt: p.updatedAt, createdAt: p.createdAt });
const enquiryOut = (e) => ({ id: sid(e), name: e.name, email: e.email, phone: e.phone || "", interest: e.interest, yearGroup: e.yearGroup || "", message: e.message, status: e.status, note: e.note || "", handledAt: e.handledAt || null, createdAt: e.createdAt });

// ── Content ──────────────────────────────────────────────────────────────────
/** What the editor sees: the saved text and, beside it, what the site shows for anything left empty. */
export const getContent = asyncHandler(async (req, res) => {
  const [saved, effective] = await Promise.all([SiteContent.getContent(), loadSite()]);
  res.json({ success: true, data: { saved: saved.toObject({ depopulate: true }), effective } });
});

export const saveContent = asyncHandler(async (req, res) => {
  const doc = await SiteContent.getContent();
  for (const [k, v] of Object.entries(req.body)) doc.set(k, v);
  doc.updatedBy = req.user._id;
  await doc.save();
  clearSiteCache();
  res.json({ success: true, message: "Website updated", data: { saved: doc.toObject({ depopulate: true }), effective: await loadSite() } });
});

// ── News ─────────────────────────────────────────────────────────────────────
async function uniqueSlug(title, exceptId) {
  const base = slugify(title);
  for (let n = 0; n < 50; n++) {
    const slug = n ? `${base}-${n + 1}` : base;
    if (!(await NewsPost.exists({ slug, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }))) return slug;
  }
  return `${base}-${Date.now()}`;
}

export const listNews = asyncHandler(async (req, res) => {
  const f = ["draft", "published"].includes(req.query.status) ? { status: req.query.status } : {};
  const { page, limit, skip } = parsePagination(req.query, 20, 50);
  const [items, total] = await Promise.all([NewsPost.find(f).sort({ updatedAt: -1 }).skip(skip).limit(limit), NewsPost.countDocuments(f)]);
  res.json({ success: true, data: paginatedResponse({ items: items.map(postOut), total, page, limit }) });
});

export const createNews = asyncHandler(async (req, res) => {
  const { publish, ...rest } = req.body;
  const p = await NewsPost.create({ ...rest, slug: await uniqueSlug(rest.title), author: req.user._id, status: publish ? "published" : "draft", publishedAt: publish ? new Date() : undefined });
  res.status(201).json({ success: true, message: publish ? "Published" : "Saved as a draft", data: { post: postOut(p) } });
});

export const updateNews = asyncHandler(async (req, res) => {
  const p = await NewsPost.findById(oid(req.params.id, "Post"));
  if (!p) throw ApiError.notFound("Post not found");
  const { publish, ...rest } = req.body;
  if (rest.title && rest.title !== p.title && p.status === "draft") p.slug = await uniqueSlug(rest.title, p._id); // a published link never changes
  p.set(rest);
  if (publish === true && p.status !== "published") { p.status = "published"; p.publishedAt = new Date(); }
  if (publish === false && p.status === "published") p.status = "draft";
  await p.save();
  res.json({ success: true, message: "Saved", data: { post: postOut(p) } });
});

export const deleteNews = asyncHandler(async (req, res) => {
  const p = await NewsPost.findByIdAndDelete(oid(req.params.id, "Post"));
  if (!p) throw ApiError.notFound("Post not found");
  res.json({ success: true, message: "Deleted" });
});

// ── Enquiries ────────────────────────────────────────────────────────────────
export const listEnquiries = asyncHandler(async (req, res) => {
  const f = ["new", "replied", "closed"].includes(req.query.status) ? { status: req.query.status } : {};
  const { page, limit, skip } = parsePagination(req.query, 20, 50);
  const [items, total, fresh] = await Promise.all([Enquiry.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit), Enquiry.countDocuments(f), Enquiry.countDocuments({ status: "new" })]);
  res.json({ success: true, data: { ...paginatedResponse({ items: items.map(enquiryOut), total, page, limit }), newCount: fresh } });
});

export const updateEnquiry = asyncHandler(async (req, res) => {
  const e = await Enquiry.findByIdAndUpdate(oid(req.params.id, "Enquiry"), { $set: { status: req.body.status, note: req.body.note ?? undefined, handledBy: req.user._id, handledAt: new Date() } }, { new: true });
  if (!e) throw ApiError.notFound("Enquiry not found");
  res.json({ success: true, data: { enquiry: enquiryOut(e) } });
});
