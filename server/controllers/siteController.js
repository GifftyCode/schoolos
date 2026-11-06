import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import Enquiry from "../models/Enquiry.js";
import NewsPost from "../models/NewsPost.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/roles.js";
import { baseUrl, galleryImages, loadSite, pages, publishedNews } from "../services/site.js";
import SiteImage from "../models/SiteImage.js";
import mongoose from "mongoose";
import { notifySafe } from "../services/notifications.js";
import { esc } from "../services/richText.js";

const CSS_PATH = path.resolve("public/site.css");
const cssVersion = () => { try { return Math.floor(fs.statSync(CSS_PATH).mtimeMs).toString(36); } catch { return "1"; } };
const PAGE_SIZE = 9;

const html = (res, body, { cache = true, status = 200 } = {}) => {
  res.status(status).set("Content-Type", "text/html; charset=utf-8");
  // Pages are the same for everyone, so browsers and CDNs may keep them briefly; the editor's changes show within minutes.
  res.set("Cache-Control", cache ? "public, max-age=120, stale-while-revalidate=600" : "no-store");
  res.send(body);
};
const ctxFor = async (req) => ({ site: await loadSite(), base: baseUrl(req), cssV: cssVersion() });
const render = async (req) => pages(await ctxFor(req));

export const home = asyncHandler(async (req, res) => html(res, (await render(req)).home(await publishedNews(3), await galleryImages(6))));
export const gallery = asyncHandler(async (req, res) => html(res, (await render(req)).gallery(await galleryImages())));
export const about = asyncHandler(async (req, res) => html(res, (await render(req)).about()));
export const admissions = asyncHandler(async (req, res) => html(res, (await render(req)).admissions()));

export const newsIndex = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const total = await NewsPost.countDocuments({ status: "published" });
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  html(res, (await render(req)).newsIndex(await publishedNews(PAGE_SIZE, (Math.min(page, totalPages) - 1) * PAGE_SIZE), Math.min(page, totalPages), totalPages));
});

export const post = asyncHandler(async (req, res, next) => {
  const p = await NewsPost.findOne({ slug: String(req.params.slug).toLowerCase(), status: "published" }).populate("cover", "alt caption width height thumb.width");
  if (!p) return next();
  html(res, (await render(req)).post(p));
});

export const contactPage = asyncHandler(async (req, res) => html(res, (await render(req)).contact({ sent: req.query.sent === "1" }), { cache: req.query.sent !== "1" }));

const enquirySchema = z.object({
  name: z.string().trim().min(2, "Please tell us your name").max(100),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address").max(160),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  interest: z.enum(["admissions", "visit", "general"]).catch("general"),
  yearGroup: z.string().trim().max(40).optional().or(z.literal("")),
  message: z.string().trim().min(10, "Please write a few words so we can help").max(2000),
});

export const sendEnquiry = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  // Bots fill the hidden field or post within a second of loading the page. Thank them and drop it.
  const tooFast = Number(body.t) && Date.now() - Number(body.t) < 2000;
  if (body.website || tooFast) return res.redirect(303, "/contact?sent=1");
  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) {
    const errors = {};
    for (const i of parsed.error.issues) errors[i.path[0]] ??= i.message;
    return html(res, (await render(req)).contact({ values: body, errors }), { cache: false, status: 422 });
  }
  const e = await Enquiry.create(parsed.data);
  const staff = await User.find({ isActive: true, role: { $in: [ROLES.ADMISSIONS_OFFICER, ROLES.ADMIN, ROLES.SUPER_ADMIN] } }).select("_id");
  await notifySafe({ users: staff.map((u) => u._id), category: "admissions", link: "/dashboard/website?tab=enquiries", title: "New website enquiry", body: `${e.name} wrote about ${e.interest === "visit" ? "a visit" : e.interest === "admissions" ? "admissions" : "the school"}.`, dedupeKey: `enquiry:${e._id}` });
  res.redirect(303, "/contact?sent=1");
});

export const sitemap = asyncHandler(async (req, res) => {
  const base = baseUrl(req);
  const posts = await NewsPost.find({ status: "published" }).sort({ publishedAt: -1 }).limit(1000).select("slug updatedAt");
  const hasGallery = (await SiteImage.countDocuments({ gallery: true })) > 0;
  const urls = [["/", 1.0], ["/about", 0.8], ["/admissions", 0.9], ...(hasGallery ? [["/gallery", 0.6]] : []), ["/news", 0.7], ["/contact", 0.6]].map(([p, pr]) => `<url><loc>${esc(base + p)}</loc><priority>${pr}</priority></url>`)
    .concat(posts.map((x) => `<url><loc>${esc(`${base}/news/${x.slug}`)}</loc><lastmod>${x.updatedAt.toISOString()}</lastmod><priority>0.5</priority></url>`));
  res.set("Content-Type", "application/xml; charset=utf-8").set("Cache-Control", "public, max-age=3600");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
});

/** The pictures themselves. Each file's address never changes (a new upload is a new address), so browsers and CDNs may keep it for a year. */
export const media = asyncHandler(async (req, res, next) => {
  const { id, variant } = req.params;
  if (!mongoose.isValidObjectId(id) || !["full", "thumb"].includes(variant)) return next();
  const image = await SiteImage.findById(id).select(`+${variant}.data ${variant}.mime`);
  if (!image) return next();
  res.set({
    "Content-Type": image[variant].mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin", // the portal shows these thumbnails from another address
    "X-Content-Type-Options": "nosniff",
    ETag: `"${id}-${variant}"`,
  });
  if (req.fresh) return res.sendStatus(304);
  res.send(image[variant].data);
});

export const robots = (req, res) => {
  res.set("Content-Type", "text/plain; charset=utf-8").set("Cache-Control", "public, max-age=3600");
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard\nDisallow: /login\n\nSitemap: ${baseUrl(req)}/sitemap.xml\n`);
};

export const notFound = asyncHandler(async (req, res) => html(res, (await render(req)).notFound(), { cache: false, status: 404 }));
