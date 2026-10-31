import Notification from "../models/Notification.js";
import NotificationPreference from "../models/NotificationPreference.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { CATEGORIES, CATEGORY_IDS, CHANNELS, resolvePrefs } from "../utils/notificationCategories.js";
import { normalizePhone } from "../utils/phone.js";
import { isEmailConfigured } from "../services/emailService.js";
import { isSmsConfigured } from "../services/sms.js";

const toItem = (n) => ({ _id: n._id, category: n.category, title: n.title, body: n.body, link: n.link, read: Boolean(n.readAt), createdAt: n.createdAt });
const mine = (req) => ({ user: req.user._id, inApp: true });

// GET /api/notifications?unread=true&limit=20&before=<iso>
export const listNotifications = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const filter = { ...mine(req), ...(req.query.unread === "true" ? { readAt: null } : {}), ...(req.query.before ? { createdAt: { $lt: new Date(req.query.before) } } : {}) };
  const [items, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit + 1),
    Notification.countDocuments({ ...mine(req), readAt: null }),
  ]);
  res.json({ success: true, data: { items: items.slice(0, limit).map(toItem), hasMore: items.length > limit, unread } });
});

// GET /api/notifications/unread-count — polled by the bell
export const unreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { unread: await Notification.countDocuments({ ...mine(req), readAt: null }) } });
});

// POST /api/notifications/:id/read
export const markRead = asyncHandler(async (req, res) => {
  // Scoped to the signed-in user, so someone else's id is simply "not found".
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, ...mine(req), readAt: null }, { $set: { readAt: new Date() } }, { new: true });
  if (!n && !(await Notification.exists({ _id: req.params.id, ...mine(req) }))) throw ApiError.notFound("Notification not found");
  res.json({ success: true, data: { unread: await Notification.countDocuments({ ...mine(req), readAt: null }) } });
});

// POST /api/notifications/read-all
export const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ ...mine(req), readAt: null }, { $set: { readAt: new Date() } });
  res.json({ success: true, data: { unread: 0 } });
});

async function preferencesView(user) {
  const saved = await NotificationPreference.findOne({ user: user._id });
  const prefs = resolvePrefs(saved?.prefs);
  const fresh = await User.findById(user._id).select("phone");
  return {
    categories: CATEGORY_IDS.map((id) => ({ id, label: CATEGORIES[id].label, description: CATEGORIES[id].description, channels: prefs[id] })),
    phone: fresh.phone || "",
    phoneUsable: normalizePhone(fresh.phone) !== null,
    // Honest about what can actually be delivered right now.
    emailAvailable: isEmailConfigured(),
    smsAvailable: isSmsConfigured(),
  };
}

// GET /api/notifications/preferences
export const getPreferences = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await preferencesView(req.user) });
});

// PATCH /api/notifications/preferences  { preferences?: { [category]: { inApp?, email?, sms? } }, phone?: string }
export const updatePreferences = asyncHandler(async (req, res) => {
  const { preferences, phone } = req.body;

  if (phone !== undefined) {
    const trimmed = String(phone).trim();
    if (trimmed && normalizePhone(trimmed) === null) {
      throw ApiError.badRequest("Enter a valid phone number, like 0803 123 4567 or +234 803 123 4567", [{ field: "phone", message: "Enter a valid phone number" }]);
    }
    await User.updateOne({ _id: req.user._id }, { $set: { phone: trimmed } });
  }

  if (preferences) {
    const saved = (await NotificationPreference.findOne({ user: req.user._id }))?.prefs ?? {};
    const next = { ...saved };
    for (const [category, channels] of Object.entries(preferences)) {
      if (!CATEGORY_IDS.includes(category)) continue;
      next[category] = { ...(next[category] ?? {}) };
      for (const ch of CHANNELS) if (typeof channels?.[ch] === "boolean") next[category][ch] = channels[ch];
    }
    await NotificationPreference.findOneAndUpdate({ user: req.user._id }, { $set: { prefs: next } }, { upsert: true });
  }
  res.json({ success: true, message: "Saved", data: await preferencesView(req.user) });
});
