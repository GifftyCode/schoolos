import User from "../models/User.js";
import Notification from "../models/Notification.js";
import NotificationPreference from "../models/NotificationPreference.js";
import Delivery from "../models/Delivery.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { resolvePrefs } from "../utils/notificationCategories.js";
import { normalizePhone } from "../utils/phone.js";
import { logger } from "../config/logger.js";
import { unique } from "./recipients.js";

/**
 * Tell people something, through whichever channels each of them has chosen (in-app, email, SMS, and WhatsApp for those who opted in).
 *
 *   await notify({
 *     users: [parentId, ...],           // user ids
 *     category: "attendance",           // decides which of their settings applies
 *     title: "Ada was marked absent",
 *     body: "…",
 *     link: "/dashboard/attendance",    // where "open" goes in the portal
 *     dedupeKey: "absent:<student>:<date>", // optional: never notify the same person twice for this
 *     sms: "Short SMS text",            // optional: defaults to title + body
 *   })
 *
 * What it does for each person: applies their preferences, records an in-app
 * notification, and queues an email and/or SMS in the outbox (sent by the worker, with
 * retries). Inactive accounts are skipped, as are students' auto-generated school
 * addresses, which have no mailbox.
 *
 * @returns {{ notified: number, emails: number, sms: number, whatsapp: number }}
 */
export async function notify({ users, category, title, body = "", link = "", dedupeKey, sms }) {
  const ids = unique(users ?? []);
  if (ids.length === 0) return { notified: 0, emails: 0, sms: 0, whatsapp: 0 };

  const [accounts, saved, settings] = await Promise.all([
    User.find({ _id: { $in: ids }, isActive: true }).select("firstName email phone"),
    NotificationPreference.find({ user: { $in: ids } }),
    SchoolSettings.getSettings(),
  ]);
  const savedBy = new Map(saved.map((p) => [String(p.user), p.prefs]));
  const consentBy = new Map(saved.filter((p) => p.whatsapp?.consentAt && !p.whatsapp?.optedOutAt).map((p) => [String(p.user), true]));
  const noMailbox = (email) => !email || email.toLowerCase().endsWith(`@${String(settings.studentEmailDomain).toLowerCase()}`);
  const smsText = `${(settings.shortName || settings.schoolName).slice(0, 24)}: ${sms ?? `${title}. ${body}`}`.replace(/\s+/g, " ").trim().slice(0, 300);

  const plan = accounts.flatMap((u) => {
    const ch = resolvePrefs(savedBy.get(String(u._id)))[category];
    const email = ch.email && !noMailbox(u.email);
    const phone = ch.sms ? normalizePhone(u.phone) : null;
    // WhatsApp only with the person's own opt-in, and only if they have a usable number.
    const whatsapp = ch.whatsapp && consentBy.get(String(u._id)) ? normalizePhone(u.phone) : null;
    return ch.inApp || email || phone || whatsapp ? [{ user: u, inApp: ch.inApp, email, phone, whatsapp }] : [];
  });
  if (plan.length === 0) return { notified: 0, emails: 0, sms: 0, whatsapp: 0 };

  const docs = plan.map((p) => ({ user: p.user._id, category, title, body, link, inApp: p.inApp, ...(dedupeKey ? { dedupeKey } : {}) }));
  let created; // index in `plan` → notification _id, only for ones that were newly created
  if (dedupeKey) {
    const res = await Notification.bulkWrite(
      docs.map((d) => ({ updateOne: { filter: { user: d.user, dedupeKey }, update: { $setOnInsert: { ...d, createdAt: new Date() } }, upsert: true } })),
      { ordered: false }
    );
    created = new Map(Object.entries(res.upsertedIds ?? {}).map(([i, id]) => [Number(i), id]));
  } else {
    const inserted = await Notification.insertMany(docs);
    created = new Map(inserted.map((n, i) => [i, n._id]));
  }

  const deliveries = [];
  plan.forEach((p, i) => {
    const notification = created.get(i);
    if (!notification) return; // already notified for this event
    if (p.email) deliveries.push({ notification, user: p.user._id, channel: "email", to: p.user.email, firstName: p.user.firstName, subject: title, body, link });
    if (p.phone) deliveries.push({ notification, user: p.user._id, channel: "sms", to: p.phone, firstName: p.user.firstName, body: smsText, link });
    if (p.whatsapp) deliveries.push({ notification, user: p.user._id, channel: "whatsapp", to: p.whatsapp, firstName: p.user.firstName, subject: title, body: body || title, link });
  });
  if (deliveries.length) await Delivery.insertMany(deliveries);

  return {
    notified: created.size,
    emails: deliveries.filter((d) => d.channel === "email").length,
    sms: deliveries.filter((d) => d.channel === "sms").length,
    whatsapp: deliveries.filter((d) => d.channel === "whatsapp").length,
  };
}

/** Same as notify() but never throws, for side effects of an action that must not fail because of them. */
export async function notifySafe(args) {
  try {
    return await notify(args);
  } catch (err) {
    logger.error({ err, category: args?.category }, "[notify] failed");
    return { notified: 0, emails: 0, sms: 0, whatsapp: 0 };
  }
}
