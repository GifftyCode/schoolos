import mongoose from "mongoose";
import Enquiry from "../models/Enquiry.js";
import NewsPost from "../models/NewsPost.js";
import SiteContent from "../models/SiteContent.js";
import SiteImage from "../models/SiteImage.js";
import { imageInfo } from "../utils/imageInfo.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { clearSiteCache, loadSite } from "../services/site.js";
import { slugify } from "../services/richText.js";

const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const postOut = (p) => ({ cover: p.cover ? sid(p.cover) : null, id: sid(p), title: p.title, slug: p.slug, kind: p.kind, summary: p.summary, body: p.body, status: p.status, publishedAt: p.publishedAt || null, eventDate: p.eventDate || null, updatedAt: p.updatedAt, createdAt: p.createdAt });
const enquiryOut = (e) => ({ id: sid(e), name: e.name, email: e.email, phone: e.phone || "", interest: e.interest, yearGroup: e.yearGroup || "", message: e.message, status: e.status, note: e.note || "", handledAt: e.handledAt || null, createdAt: e.createdAt });

// ── Content ──────────────────────────────────────────────────────────────────
/** What the editor sees: the saved text and, beside it, what the site shows for anything left empty. */
export const getContent = asyncHandler(async (req, res) => {
  const [saved, effective] = await Promise.all([SiteContent.getContent(), loadSite()]);
  res.json({ success: true, data: { saved: saved.toObject({ depopulate: true }), effective } });
});

export const saveContent = asyncHandler(async (req, res) => {
  const doc = await SiteContent.getContent();
  for (const [k, v] of Object.entries(req.body)) {
    // Each field of the hero is set on its own, so editing the words never removes the hero photo.
    if (k === "hero") for (const [hk, hv] of Object.entries(v)) doc.set(`hero.${hk}`, hv);
    else doc.set(k, v);
  }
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
  const { coverId, ...fields } = rest;
  await assertImage(coverId);
  const p = await NewsPost.create({ ...fields, cover: coverId || null, slug: await uniqueSlug(fields.title), author: req.user._id, status: publish ? "published" : "draft", publishedAt: publish ? new Date() : undefined });
  res.status(201).json({ success: true, message: publish ? "Published" : "Saved as a draft", data: { post: postOut(p) } });
});

export const updateNews = asyncHandler(async (req, res) => {
  const p = await NewsPost.findById(oid(req.params.id, "Post"));
  if (!p) throw ApiError.notFound("Post not found");
  const { publish, ...rest } = req.body;
  if (rest.title && rest.title !== p.title && p.status === "draft") p.slug = await uniqueSlug(rest.title, p._id); // a published link never changes
  const { coverId, ...fields } = rest;
  if (coverId !== undefined) { await assertImage(coverId); p.cover = coverId; }
  p.set(fields);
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

// ── Photos ───────────────────────────────────────────────────────────────────
const MAX_IMAGES = 150;
const LIMITS = { full: { bytes: 1_800_000, longest: 2400 }, thumb: { bytes: 300_000, longest: 900 } };

async function assertImage(id) {
  if (id && !(await SiteImage.exists({ _id: id }))) throw ApiError.badRequest("That picture no longer exists.");
}

/** Checks the real bytes of one uploaded size: it must be a JPEG, PNG or WebP of sensible size. */
function checkVariant(file, kind) {
  const info = imageInfo(file.buffer);
  const lim = LIMITS[kind];
  if (!info) throw ApiError.badRequest("That file isn't a JPEG, PNG or WebP picture.");
  if (file.size > lim.bytes) throw ApiError.badRequest(`The ${kind === "full" ? "photo" : "preview"} is too large. Photos are prepared in your browser; try again or pick a smaller picture.`);
  if (!info.width || !info.height || Math.max(info.width, info.height) > lim.longest) throw ApiError.badRequest("That picture's dimensions aren't allowed.");
  return info;
}

const imageOut = (i, heroId) => ({ id: sid(i), alt: i.alt, caption: i.caption || "", width: i.width, height: i.height, gallery: i.gallery, order: i.order, isHero: heroId === sid(i), createdAt: i.createdAt });

export const listImages = asyncHandler(async (req, res) => {
  const [images, content] = await Promise.all([SiteImage.find().sort({ createdAt: -1 }).select("alt caption width height gallery order createdAt"), SiteContent.getContent()]);
  const hero = content.hero?.image ? sid(content.hero.image) : null;
  res.json({ success: true, data: { images: images.map((i) => imageOut(i, hero)), limit: MAX_IMAGES } });
});

export const uploadImage = asyncHandler(async (req, res) => {
  const full = req.files?.full?.[0], thumb = req.files?.thumb?.[0];
  if (!full || !thumb) throw ApiError.badRequest("Choose a photo to upload.");
  const alt = String(req.body.alt ?? "").trim(), caption = String(req.body.caption ?? "").trim().slice(0, 200);
  if (alt.length < 3 || alt.length > 160) throw ApiError.badRequest("Describe the picture in a few words (for people who can't see it, and for search engines).");
  if ((await SiteImage.countDocuments()) >= MAX_IMAGES) throw ApiError.conflict(`You can keep up to ${MAX_IMAGES} photos. Delete some you no longer use first.`);
  const fi = checkVariant(full, "full"), ti = checkVariant(thumb, "thumb");
  const image = await SiteImage.create({
    alt, caption, width: fi.width, height: fi.height, gallery: req.body.gallery === "true", uploadedBy: req.user._id,
    full: { mime: fi.mime, size: full.size, data: full.buffer },
    thumb: { mime: ti.mime, size: thumb.size, data: thumb.buffer, width: ti.width, height: ti.height },
  });
  clearSiteCache();
  res.status(201).json({ success: true, message: "Photo added", data: { image: imageOut(image, null) } });
});

export const updateImage = asyncHandler(async (req, res) => {
  const image = await SiteImage.findByIdAndUpdate(oid(req.params.id, "Photo"), { $set: req.body }, { new: true }).select("alt caption width height gallery order createdAt");
  if (!image) throw ApiError.notFound("Photo not found");
  clearSiteCache();
  const content = await SiteContent.getContent();
  res.json({ success: true, message: "Saved", data: { image: imageOut(image, content.hero?.image ? sid(content.hero.image) : null) } });
});

export const deleteImage = asyncHandler(async (req, res) => {
  const id = oid(req.params.id, "Photo");
  const image = await SiteImage.findByIdAndDelete(id);
  if (!image) throw ApiError.notFound("Photo not found");
  // Anywhere it was used simply goes back to having no picture.
  await Promise.all([NewsPost.updateMany({ cover: id }, { $set: { cover: null } }), SiteContent.updateMany({ "hero.image": id }, { $set: { "hero.image": null } })]);
  clearSiteCache();
  res.json({ success: true, message: "Photo deleted" });
});

export const setHero = asyncHandler(async (req, res) => {
  await assertImage(req.body.imageId);
  const doc = await SiteContent.getContent();
  doc.set("hero.image", req.body.imageId);
  doc.updatedBy = req.user._id;
  await doc.save();
  clearSiteCache();
  res.json({ success: true, message: req.body.imageId ? "Front-page photo set" : "Front-page photo removed" });
});
