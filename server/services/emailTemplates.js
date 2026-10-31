import { env } from "../config/env.js";

const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// One branded shell for every email (navy / ivory / champagne, matching the app).
function layout({ preheader, heading, bodyHtml, cta, footnote }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#faf7f1;font-family:Inter,Segoe UI,Arial,sans-serif;color:#23262b;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px;"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d7dee8;border-radius:8px;overflow:hidden;">
    <tr><td style="background:#0a1220;padding:24px 32px;color:#fdfcfa;font-family:Georgia,serif;font-size:18px;letter-spacing:.5px;">
      ${esc(env.SCHOOL_NAME)}
    </td></tr>
    <tr><td style="padding:32px;">
      <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-weight:500;font-size:22px;color:#0f1a2b;">${esc(heading)}</h1>
      <div style="font-size:15px;line-height:1.6;color:#23262b;">${bodyHtml}</div>
      ${
        cta
          ? `<p style="margin:28px 0;"><a href="${esc(cta.url)}" style="background:#0f1a2b;color:#fdfcfa;text-decoration:none;padding:12px 22px;border-radius:6px;font-size:14px;font-weight:600;display:inline-block;">${esc(cta.label)}</a></p>
      <p style="font-size:12px;color:#3d5273;word-break:break-all;">Button not working? Paste this link into your browser:<br>${esc(cta.url)}</p>`
          : ""
      }
      ${footnote ? `<p style="margin-top:24px;font-size:12px;color:#3d5273;">${esc(footnote)}</p>` : ""}
    </td></tr>
    <tr><td style="background:#faf7f1;padding:16px 32px;font-size:11px;color:#3d5273;">
      &copy; ${new Date().getFullYear()} ${esc(env.SCHOOL_NAME)}. This is an automated message — please do not reply.
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

const link = (path, token) => `${env.CLIENT_URL}${path}?token=${encodeURIComponent(token)}`;

export function verifyEmailTemplate({ firstName, token }) {
  const url = link("/verify-email", token);
  return {
    subject: `Verify your email — ${env.SCHOOL_NAME}`,
    text: `Hello ${firstName},\n\nConfirm your email address to finish setting up your account:\n${url}\n\nThis link expires in 24 hours. If you didn't create an account, ignore this email.`,
    html: layout({
      preheader: "Confirm your email address to finish setting up your account.",
      heading: `Welcome, ${firstName}`,
      bodyHtml: "<p>Please confirm your email address to finish setting up your account.</p>",
      cta: { label: "Verify email address", url },
      footnote: "This link expires in 24 hours. If you didn't create an account, you can ignore this email.",
    }),
  };
}

export function resetPasswordTemplate({ firstName, token }) {
  const url = link("/reset-password", token);
  return {
    subject: `Reset your password — ${env.SCHOOL_NAME}`,
    text: `Hello ${firstName},\n\nWe received a request to reset your password:\n${url}\n\nThis link expires in 30 minutes. If you didn't ask for this, ignore this email — your password won't change.`,
    html: layout({
      preheader: "Use this link to choose a new password.",
      heading: "Reset your password",
      bodyHtml: `<p>Hello ${esc(firstName)}, we received a request to reset your password.</p>`,
      cta: { label: "Choose a new password", url },
      footnote: "This link expires in 30 minutes. If you didn't request it, ignore this email — your password won't change.",
    }),
  };
}

export function passwordChangedTemplate({ firstName }) {
  return {
    subject: `Your password was changed — ${env.SCHOOL_NAME}`,
    text: `Hello ${firstName},\n\nYour password was just changed and you've been signed out of all devices. If this wasn't you, contact the school office immediately.`,
    html: layout({
      preheader: "Your password was changed.",
      heading: "Password changed",
      bodyHtml: `<p>Hello ${esc(firstName)}, your password was just changed and you've been signed out of all devices.</p><p>If this wasn't you, contact the school office immediately.</p>`,
    }),
  };
}

export function inviteTemplate({ firstName, role, token }) {
  const url = `${link("/reset-password", token)}&invite=1`;
  const roleLabel = String(role || "").replace(/_/g, " ");
  return {
    subject: `You're invited to ${env.SCHOOL_NAME}`,
    text: `Hello ${firstName},\n\nAn account has been created for you at ${env.SCHOOL_NAME} (${roleLabel}). Set your password to get started:\n${url}\n\nThis link expires in 7 days.`,
    html: layout({
      preheader: "Your account is ready — set your password to get started.",
      heading: `Welcome, ${firstName}`,
      bodyHtml: `<p>An account has been created for you at ${esc(env.SCHOOL_NAME)} as <strong>${esc(roleLabel)}</strong>.</p><p>Set your password to get started.</p>`,
      cta: { label: "Set up my account", url },
      footnote: "This link expires in 7 days. If you weren't expecting this, you can ignore this email.",
    }),
  };
}

/** Generic notification email: the title, the message, and a button into the portal. */
export function notificationTemplate({ firstName, title, body, link }) {
  const url = link ? `${env.CLIENT_URL}${link}` : null;
  const paragraphs = String(body || "")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return {
    subject: title,
    text: `Hello ${firstName},\n\n${title}\n\n${body || ""}${url ? `\n\nOpen in the portal: ${url}` : ""}\n\nChange which emails you receive: ${env.CLIENT_URL}/dashboard/notifications`,
    html: layout({
      preheader: String(body || title).slice(0, 110),
      heading: title,
      bodyHtml: `<p style="margin:0 0 12px;">Hello ${esc(firstName)},</p>${paragraphs}`,
      cta: url ? { label: "Open in the portal", url } : undefined,
      footnote: `You're getting this email because of your notification settings. You can change what you receive at ${env.CLIENT_URL}/dashboard/notifications`,
    }),
  };
}
