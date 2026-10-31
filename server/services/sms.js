import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * SMS delivery behind one function, so a different provider is a new driver here
 * and nothing else changes.
 *
 * Returns { status, error?, retry? }:
 *   "sent"    accepted by the gateway
 *   "skipped" no real gateway configured (the "log" driver, or Termii without a key)
 *   "failed"  rejected or unreachable. `retry: false` marks errors a retry can't fix
 *             (bad number, bad credentials, no balance), so they aren't retried pointlessly.
 *
 * `to` is digits in international form without "+", e.g. "2348031234567" (see utils/phone.js).
 */
export async function sendSms({ to, message }) {
  if (env.SMS_DRIVER === "termii") return sendViaTermii({ to, message });
  logger.info({ to, message }, "[sms] SMS_DRIVER=log, message not sent (dev log)");
  return { status: "skipped" };
}

export const isSmsConfigured = () => env.SMS_DRIVER === "termii" && Boolean(env.TERMII_API_KEY);

async function sendViaTermii({ to, message }) {
  if (!env.TERMII_API_KEY) {
    logger.warn("[sms] SMS_DRIVER=termii but TERMII_API_KEY is not set");
    return { status: "skipped", error: "TERMII_API_KEY is not set" };
  }
  try {
    const res = await fetch("https://api.ng.termii.com/api/sms/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: env.TERMII_API_KEY, to, from: env.TERMII_SENDER_ID, sms: message, type: "plain", channel: "generic" }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { status: "sent" };
    const error = body.message || `Termii returned ${res.status}`;
    logger.error({ to, status: res.status, error }, "[sms] Termii rejected the message");
    // 5xx and rate limits are worth retrying; a rejected number or key is not.
    return { status: "failed", error, retry: res.status >= 500 || res.status === 429 };
  } catch (err) {
    logger.error({ err, to }, "[sms] Termii unreachable");
    return { status: "failed", error: err.name === "TimeoutError" ? "Termii timed out" : err.message };
  }
}
