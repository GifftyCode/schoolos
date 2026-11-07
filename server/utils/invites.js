import User from "../models/User.js";
import { generateOneTimeToken } from "./tokens.js";
import { sendEmail } from "../services/emailService.js";
import { inviteTemplate } from "../services/emailTemplates.js";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Emails a newly created user a link to set their own password.
 * Reuses the one-time reset-token mechanism (hashed at rest), with a
 * 7-day lifetime. Returns true only if the email was handed to the provider;
 * callers fall back to showing the admin a temporary password when it isn't
 * (no mail provider configured, or a send failure) so nobody is locked out.
 *
 * Call AFTER the creating transaction commits, so a rollback never
 * leaves a live invite pointing at an account that doesn't exist.
 */
export async function sendAccountInvite(user) {
  const { raw, hash } = generateOneTimeToken();
  await User.findByIdAndUpdate(user._id, {
    passwordResetToken: hash,
    passwordResetExpires: new Date(Date.now() + INVITE_TTL_MS),
  });
  const mail = inviteTemplate({ firstName: user.firstName, role: user.role, token: raw, lang: user.language });
  return sendEmail({ to: user.email, ...mail });
}
