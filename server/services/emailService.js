import { Resend } from "resend";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/**
 * Sends a transactional email through Resend.
 *
 * Never throws: a mail-provider outage must not fail a registration or a
 * password-reset request. Returns true when handed to the provider.
 * With no RESEND_API_KEY (local dev), the message is logged instead, links
 * included, so flows can be tested without an account.
 */
export async function sendEmail({ to, subject, html, text }) {
  if (!resend) {
    logger.info({ to, subject, text }, "[email] RESEND_API_KEY not set — email not sent (dev log)");
    return false;
  }
  try {
    const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text });
    if (error) {
      logger.error({ err: error, to, subject }, "[email] provider rejected message");
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ err, to, subject }, "[email] send failed");
    return false;
  }
}
