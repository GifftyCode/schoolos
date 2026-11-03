import crypto from "node:crypto";
import Delivery from "../models/Delivery.js";
import NotificationPreference from "../models/NotificationPreference.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendWhatsappText } from "../services/whatsapp.js";

// Meta calls this address when a message is delivered or read, and when someone replies to the school.

/** Meta signs every call with the app secret; anything unsigned or mis-signed is refused. */
export function isValidSignature(rawBody, header, secret = env.WHATSAPP_APP_SECRET) {
  if (!secret || !rawBody || !header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = header.slice(7);
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

// GET: Meta checks we own this address when the webhook is first connected.
export const verify = (req, res) => {
  // The API's input cleaner turns the dots in Meta's parameter names into underscores, so accept either spelling.
  const q = req.query;
  const mode = q["hub.mode"] ?? q.hub_mode, token = q["hub.verify_token"] ?? q.hub_verify_token, challenge = q["hub.challenge"] ?? q.hub_challenge;
  if (mode === "subscribe" && env.WHATSAPP_VERIFY_TOKEN && token === env.WHATSAPP_VERIFY_TOKEN) return res.status(200).type("text/plain").send(String(challenge));
  return res.sendStatus(403);
};

const STOP = /^\s*(stop|unsubscribe|cancel|opt[\s-]?out|end)\s*[.!]?\s*$/i;

async function applyStatus(s) {
  const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
  if (s.status === "delivered") await Delivery.updateOne({ providerId: s.id, deliveredAt: { $exists: false } }, { $set: { deliveredAt: at } });
  else if (s.status === "read") await Delivery.updateOne({ providerId: s.id }, { $set: { readAt: at }, $min: { deliveredAt: at } });
  else if (s.status === "failed") {
    const e = s.errors?.[0];
    // It was accepted at first and then couldn't be delivered: record why, so the office isn't left guessing.
    await Delivery.updateOne({ providerId: s.id }, { $set: { status: "failed", lastError: e ? `${e.message || e.title} (code ${e.code})` : "WhatsApp could not deliver the message" } });
  }
}

/** Someone replied STOP: withdraw their consent on that number and confirm. */
async function applyStop(from) {
  const docs = await NotificationPreference.find({ "whatsapp.number": from, "whatsapp.optedOutAt": { $exists: false } });
  for (const d of docs) {
    const prefs = { ...(d.prefs ?? {}) };
    for (const id of Object.keys(prefs)) prefs[id] = { ...prefs[id], whatsapp: false };
    await NotificationPreference.updateOne({ _id: d._id }, { $set: { prefs, "whatsapp.optedOutAt": new Date() } });
  }
  if (docs.length) {
    const name = (await SchoolSettings.getSettings()).schoolName;
    await sendWhatsappText({ to: from, text: `You won't get WhatsApp messages from ${name} any more. You can turn them back on any time in your notification settings.` });
  }
  return docs.length;
}

// POST: delivery receipts and replies
export const receive = asyncHandler(async (req, res) => {
  if (!isValidSignature(req.rawBody, req.get("x-hub-signature-256"))) {
    logger.warn({ ip: req.ip }, "[whatsapp] webhook with a bad signature");
    return res.sendStatus(401);
  }
  for (const entry of req.body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      for (const s of v.statuses ?? []) await applyStatus(s);
      for (const m of v.messages ?? []) if (m.type === "text" && m.from && STOP.test(m.text?.body ?? "")) await applyStop(String(m.from));
    }
  }
  res.sendStatus(200); // everything is acknowledged; a non-200 would make Meta retry
});
