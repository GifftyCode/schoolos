import { Resend } from "resend";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export const isEmailConfigured = () => Boolean(resend);

/**
 * Sends an email and reports exactly what happened, so the outbox can retry real
 * failures but not keep retrying when email simply isn't configured (local dev):
 *   "sent"    handed to the provider
 *   "skipped" no provider configured (the message is logged instead, links included)
 *   "failed"  the provider refused it or was unreachable
 * Never throws.
 */
export async function sendEmailDetailed({ to, subject, html, text }) {
  if (!resend) {
    logger.info({ to, subject, text }, "[email] RESEND_API_KEY not set, email not sent (dev log)");
    return { status: "skipped" };
  }
  try {
    const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text });
    if (error) {
      logger.error({ err: error, to, subject }, "[email] provider rejected message");
      return { status: "failed", error: error.message ?? String(error) };
    }
    return { status: "sent" };
  } catch (err) {
    logger.error({ err, to, subject }, "[email] send failed");
    return { status: "failed", error: err.message };
  }
}

/**
 * Fire-and-forget convenience for flows that don't queue (verification, password reset).
 * Never throws: a mail-provider outage must not fail a registration. Returns true when sent.
 */
export async function sendEmail(message) {
  return (await sendEmailDetailed(message)).status === "sent";
}
