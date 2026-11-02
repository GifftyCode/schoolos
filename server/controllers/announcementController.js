import mongoose from "mongoose";
import Announcement from "../models/Announcement.js";
import Class from "../models/Class.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isLeader } from "../services/calendarService.js";
import { feedFilter, previewAudience, publishAnnouncement, readCount } from "../services/announcements.js";

const toItem = (a, extra = {}) => ({
  _id: a._id,
  title: a.title,
  body: a.body,
  priority: a.priority,
  status: a.status,
  audienceRoles: a.audienceRoles ?? [],
  classes: (a.classes ?? []).map(String),
  expiresAt: a.expiresAt,
  publishedAt: a.publishedAt ?? null,
  sortAt: a.sortAt,
  createdAt: a.createdAt,
  ...extra,
});

/** Delivery figures are for the leaders who send announcements, not for the people who read them. */
const managerExtras = async (a) => ({
  delivery: a.delivery?.toObject?.() ?? a.delivery,
  readCount: a.status === "draft" ? 0 : await readCount(a),
});

async function assertClassesExist(ids) {
  if (!ids?.length) return;
  if ((await Class.countDocuments({ _id: { $in: ids } })) !== new Set(ids).size) {
    throw ApiError.badRequest("One of the selected classes doesn't exist");
  }
}

function assertFutureExpiry(expiresAt) {
  if (expiresAt && expiresAt <= new Date()) throw ApiError.badRequest("The expiry must be in the future");
}

const findOr404 = async (id) => {
  const a = mongoose.isValidObjectId(id) ? await Announcement.findById(id) : null;
  if (!a) throw ApiError.notFound("Announcement not found");
  return a;
};

// GET /api/announcements?status=&limit=&before=
export const listAnnouncements = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const status = ["draft", "published", "archived"].includes(req.query.status) ? req.query.status : undefined;
  const base = await feedFilter(req.user, { status });
  const filter = req.query.before ? { $and: [base, { sortAt: { $lt: new Date(req.query.before) } }] } : base;
  const docs = await Announcement.find(filter).sort({ sortAt: -1 }).limit(limit + 1);
  const page = docs.slice(0, limit);
  const manager = isLeader(req.user);
  const items = await Promise.all(page.map(async (a) => toItem(a, manager ? await managerExtras(a) : {})));
  res.json({ success: true, data: { items, hasMore: docs.length > limit } });
});

// GET /api/announcements/:id
export const getAnnouncement = asyncHandler(async (req, res) => {
  const a = await findOr404(req.params.id);
  if (!isLeader(req.user)) {
    // Same filter as the feed, so there's one definition of "may see it". Anything else is simply not found.
    const visible = await Announcement.exists({ $and: [{ _id: a._id }, await feedFilter(req.user)] });
    if (!visible) throw ApiError.notFound("Announcement not found");
  }
  res.json({ success: true, data: { announcement: toItem(a, isLeader(req.user) ? await managerExtras(a) : {}) } });
});

// POST /api/announcements/audience-preview
export const audiencePreview = asyncHandler(async (req, res) => {
  await assertClassesExist(req.body.classes);
  res.json({ success: true, data: await previewAudience(req.body) });
});

// POST /api/announcements  { …, publish?: true }
export const createAnnouncement = asyncHandler(async (req, res) => {
  const { publish, ...fields } = req.body;
  await assertClassesExist(fields.classes);
  assertFutureExpiry(fields.expiresAt);
  const draft = await Announcement.create({ ...fields, createdBy: req.user._id });
  const result = publish ? await publishAnnouncement(draft._id, req.user) : draft;
  res.status(201).json({
    success: true,
    message: publish ? "Announcement sent" : "Draft saved",
    data: { announcement: toItem(result, await managerExtras(result)) },
  });
});

// PATCH /api/announcements/:id
export const updateAnnouncement = asyncHandler(async (req, res) => {
  const a = await findOr404(req.params.id);
  if (a.status === "archived") throw ApiError.conflict("This announcement has been withdrawn and can't be edited");
  const { audienceRoles, classes, ...rest } = req.body;
  if (a.status === "published" && (audienceRoles !== undefined || classes !== undefined)) {
    throw ApiError.conflict("The audience can't change after an announcement is sent, because people have already been told. Withdraw it and send a new one.");
  }
  if (classes !== undefined) await assertClassesExist(classes);
  if (rest.expiresAt) assertFutureExpiry(rest.expiresAt);
  a.set({ ...rest, ...(audienceRoles !== undefined ? { audienceRoles } : {}), ...(classes !== undefined ? { classes } : {}) });
  await a.save();
  res.json({ success: true, message: "Saved", data: { announcement: toItem(a, await managerExtras(a)) } });
});

// POST /api/announcements/:id/publish
export const publish = asyncHandler(async (req, res) => {
  const a = await findOr404(req.params.id);
  if (a.status !== "draft") throw ApiError.conflict(a.status === "published" ? "This announcement has already been sent" : "A withdrawn announcement can't be sent");
  assertFutureExpiry(a.expiresAt);
  const sent = await publishAnnouncement(a._id, req.user);
  if (!sent) throw ApiError.conflict("This announcement has already been sent");
  res.json({ success: true, message: "Announcement sent", data: { announcement: toItem(sent, await managerExtras(sent)) } });
});

// POST /api/announcements/:id/archive — hides it from the feed; notifications already sent stay
export const archive = asyncHandler(async (req, res) => {
  const a = await findOr404(req.params.id);
  if (a.status !== "published") throw ApiError.conflict("Only a sent announcement can be withdrawn");
  a.status = "archived";
  a.archivedAt = new Date();
  await a.save();
  res.json({ success: true, message: "Announcement withdrawn", data: { announcement: toItem(a, await managerExtras(a)) } });
});

// DELETE /api/announcements/:id — drafts only; a sent announcement is a record
export const removeDraft = asyncHandler(async (req, res) => {
  const a = await findOr404(req.params.id);
  if (a.status !== "draft") throw ApiError.conflict("Only drafts can be deleted. Withdraw a sent announcement instead.");
  await a.deleteOne();
  res.json({ success: true, message: "Draft deleted" });
});
