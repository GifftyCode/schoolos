import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * WhatsApp delivery through Meta's official WhatsApp Business Cloud API.
 *
 * The school can only START a conversation with an approved template, so every notification is sent as the one
 * generic template (default name "school_update") with three fill-ins: {{1}} the headline, {{2}} the details and
 * {{3}} the school's name. Meta's rules: a fill-in can't contain line breaks, tabs or runs of spaces.
 *
 * Returns { status, providerId?, error?, retry? }, the same shape as sms.js:
 *   "sent" accepted by WhatsApp · "skipped" no real gateway configured · "failed" with `retry: false` when trying
 *   again can't help (the number isn't on WhatsApp, the token is wrong, the template isn't approved).
 *
 * `to` is digits in international form without "+", e.g. "2348031234567".
 */
export const isWhatsappConfigured = () => env.WHATSAPP_DRIVER === "meta" && Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);

/** Fill-ins for the template: one line each, no line breaks, within Meta's length limits. */
export const param = (text, max) => {
  const t = String(text ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").replace(/\s+/g, " ").trim();
  return (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t) || "-";
};

async function post(path, payload) {
  const res = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
    signal: AbortSignal.timeout(10_000),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

// Server faults and rate limits are worth retrying; anything else (not on WhatsApp, bad token, template not
// approved, number blocked) won't be fixed by trying again.
function failure(res, body, to) {
  const code = body?.error?.code;
  const error = body?.error?.error_user_msg || body?.error?.message || `WhatsApp returned ${res.status}`;
  logger.error({ to, status: res.status, code, error }, "[whatsapp] message rejected");
  return { status: "failed", error: code ? `${error} (code ${code})` : error, retry: res.status >= 500 || res.status === 429 || code === 130429 };
}

/** A notification, sent as the school's approved template. */
export async function sendWhatsapp({ to, title, body, schoolName }) {
  if (env.WHATSAPP_DRIVER !== "meta") {
    logger.info({ to, title }, "[whatsapp] WHATSAPP_DRIVER=log, message not sent (dev log)");
    return { status: "skipped" };
  }
  if (!isWhatsappConfigured()) {
    logger.warn("[whatsapp] WHATSAPP_DRIVER=meta but the access token or phone number id is not set");
    return { status: "skipped", error: "WhatsApp is not fully configured" };
  }
  try {
    const { res, body: out } = await post("messages", {
      to, type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE_NAME, language: { code: env.WHATSAPP_TEMPLATE_LANG },
        components: [{ type: "body", parameters: [param(title, 100), param(body, 700), param(schoolName, 60)].map((text) => ({ type: "text", text })) }],
      },
    });
    if (res.ok) return { status: "sent", providerId: out?.messages?.[0]?.id };
    return failure(res, out, to);
  } catch (err) {
    logger.error({ err, to }, "[whatsapp] unreachable");
    return { status: "failed", error: err.name === "TimeoutError" ? "WhatsApp timed out" : err.message };
  }
}

/** A plain reply, allowed for 24 hours after the person last messaged us (used to confirm a STOP). */
export async function sendWhatsappText({ to, text }) {
  if (!isWhatsappConfigured()) return { status: "skipped" };
  try {
    const { res, body } = await post("messages", { to, type: "text", text: { body: String(text).slice(0, 1000) } });
    return res.ok ? { status: "sent", providerId: body?.messages?.[0]?.id } : failure(res, body, to);
  } catch (err) {
    return { status: "failed", error: err.message };
  }
}
