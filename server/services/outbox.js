import Delivery from "../models/Delivery.js";
import { logger } from "../config/logger.js";
import { sendEmailDetailed } from "./emailService.js";
import { notificationTemplate } from "./emailTemplates.js";
import { sendSms } from "./sms.js";
import { sendWhatsapp } from "./whatsapp.js";
import SchoolSettings from "../models/SchoolSettings.js";

const MAX_ATTEMPTS = 4;
const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000]; // after the 1st, 2nd and 3rd failure
const STUCK_AFTER_MS = 5 * 60_000;

const defaultChannels = {
  email: (d) => sendEmailDetailed({ to: d.to, ...notificationTemplate({ firstName: d.firstName, title: d.subject, body: d.body, link: d.link, lang: d.language }) }),
  sms: (d) => sendSms({ to: d.to, message: d.body }),
  whatsapp: async (d) => sendWhatsapp({ to: d.to, title: d.subject, body: d.body, schoolName: (await SchoolSettings.getSettings()).schoolName }),
};

/**
 * Sends queued emails, SMS and WhatsApp messages. Safe to run on several servers at once: each delivery
 * is claimed atomically, so it is only ever sent by one of them.
 *
 *  - success                → "sent"
 *  - no provider configured → "skipped" (never retried)
 *  - failure                → retried after 1 min, 5 min, 30 min, then "failed" for good
 *  - a worker that crashed mid-send → its claim expires and the delivery is retried
 *
 * `channels` can be replaced in tests.
 */
export async function processOutbox({ limit = 100, now = new Date(), channels = defaultChannels } = {}) {
  await Delivery.updateMany(
    { status: "processing", processingAt: { $lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
    { $set: { status: "pending" } }
  );

  const stats = { sent: 0, skipped: 0, retried: 0, failed: 0 };
  for (let i = 0; i < limit; i++) {
    const d = await Delivery.findOneAndUpdate(
      { status: "pending", nextAttemptAt: { $lte: now } },
      { $set: { status: "processing", processingAt: now }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, new: true }
    );
    if (!d) break;

    let result;
    try {
      result = await channels[d.channel](d);
    } catch (err) {
      result = { status: "failed", error: err.message };
    }

    if (result.status === "sent") {
      await Delivery.updateOne({ _id: d._id }, { $set: { status: "sent", sentAt: new Date(), lastError: undefined, ...(result.providerId ? { providerId: result.providerId } : {}) } });
      stats.sent += 1;
    } else if (result.status === "skipped") {
      await Delivery.updateOne({ _id: d._id }, { $set: { status: "skipped", lastError: result.error } });
      stats.skipped += 1;
    } else if (result.retry === false || d.attempts >= MAX_ATTEMPTS) {
      await Delivery.updateOne({ _id: d._id }, { $set: { status: "failed", lastError: result.error } });
      logger.warn({ delivery: d._id, channel: d.channel, error: result.error }, "[outbox] giving up on delivery");
      stats.failed += 1;
    } else {
      const wait = BACKOFF_MS[Math.min(d.attempts - 1, BACKOFF_MS.length - 1)];
      await Delivery.updateOne({ _id: d._id }, { $set: { status: "pending", nextAttemptAt: new Date(now.getTime() + wait), lastError: result.error } });
      stats.retried += 1;
    }
  }
  return stats;
}
