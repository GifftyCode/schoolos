import { env } from "../config/env.js";
import { tt, render, LANGUAGES } from "../utils/messages.js";

// Words for one email, in the reader's language (English when they have none or it isn't translated).
const words = (lang) => (key, vars) => render(tt(key, vars), lang);

const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// One branded shell for every email (navy / ivory / champagne, matching the app).
function layout({ lang = "en", preheader, heading, bodyHtml, cta, footnote }) {
  const L = words(lang);
  return `<!doctype html>
<html lang="${LANGUAGES.includes(lang) ? lang : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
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
      <p style="font-size:12px;color:#3d5273;word-break:break-all;">${esc(L("Button not working? Paste this link into your browser:"))}<br>${esc(cta.url)}</p>`
          : ""
      }
      ${footnote ? `<p style="margin-top:24px;font-size:12px;color:#3d5273;">${esc(footnote)}</p>` : ""}
    </td></tr>
    <tr><td style="background:#faf7f1;padding:16px 32px;font-size:11px;color:#3d5273;">
      &copy; ${new Date().getFullYear()} ${esc(env.SCHOOL_NAME)}. ${esc(L("This is an automated message — please do not reply."))}
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

const link = (path, token) => `${env.CLIENT_URL}${path}?token=${encodeURIComponent(token)}`;

export function verifyEmailTemplate({ firstName, token, lang }) {
  const L = words(lang);
  const url = link("/verify-email", token);
  return {
    subject: L("Verify your email — {school}", { school: env.SCHOOL_NAME }),
    text: `${L("Hello {name},", { name: firstName })}\n\n${L("Confirm your email address to finish setting up your account:")}\n${url}\n\n${L("This link expires in 24 hours. If you didn't create an account, ignore this email.")}`,
    html: layout({
      lang,
      preheader: L("Confirm your email address to finish setting up your account."),
      heading: L("Welcome, {name}", { name: firstName }),
      bodyHtml: `<p>${esc(L("Please confirm your email address to finish setting up your account."))}</p>`,
      cta: { label: L("Verify email address"), url },
      footnote: L("This link expires in 24 hours. If you didn't create an account, you can ignore this email."),
    }),
  };
}

export function resetPasswordTemplate({ firstName, token, lang }) {
  const L = words(lang);
  const url = link("/reset-password", token);
  return {
    subject: L("Reset your password — {school}", { school: env.SCHOOL_NAME }),
    text: `${L("Hello {name},", { name: firstName })}\n\n${L("We received a request to reset your password:")}\n${url}\n\n${L("This link expires in 30 minutes. If you didn't ask for this, ignore this email — your password won't change.")}`,
    html: layout({
      lang,
      preheader: L("Use this link to choose a new password."),
      heading: L("Reset your password"),
      bodyHtml: `<p>${esc(L("Hello {name}, we received a request to reset your password.", { name: firstName }))}</p>`,
      cta: { label: L("Choose a new password"), url },
      footnote: L("This link expires in 30 minutes. If you didn't request it, ignore this email — your password won't change."),
    }),
  };
}

export function passwordChangedTemplate({ firstName, lang }) {
  const L = words(lang);
  return {
    subject: L("Your password was changed — {school}", { school: env.SCHOOL_NAME }),
    text: `${L("Hello {name},", { name: firstName })}\n\n${L("Your password was just changed and you've been signed out of all devices. If this wasn't you, contact the school office immediately.")}`,
    html: layout({
      lang,
      preheader: L("Your password was changed."),
      heading: L("Password changed"),
      bodyHtml: `<p>${esc(L("Hello {name}, your password was just changed and you've been signed out of all devices.", { name: firstName }))}</p><p>${esc(L("If this wasn't you, contact the school office immediately."))}</p>`,
    }),
  };
}

export function inviteTemplate({ firstName, role, token, lang }) {
  const L = words(lang);
  const url = `${link("/reset-password", token)}&invite=1`;
  const roleLabel = L(String(role || "").replace(/_/g, " "));
  return {
    subject: L("You're invited to {school}", { school: env.SCHOOL_NAME }),
    text: `${L("Hello {name},", { name: firstName })}\n\n${L("An account has been created for you at {school} ({role}). Set your password to get started:", { school: env.SCHOOL_NAME, role: roleLabel })}\n${url}\n\n${L("This link expires in 7 days.")}`,
    html: layout({
      lang,
      preheader: L("Your account is ready — set your password to get started."),
      heading: L("Welcome, {name}", { name: firstName }),
      bodyHtml: `<p>${esc(L("An account has been created for you at {school} as", { school: env.SCHOOL_NAME }))} <strong>${esc(roleLabel)}</strong>.</p><p>${esc(L("Set your password to get started."))}</p>`,
      cta: { label: L("Set up my account"), url },
      footnote: L("This link expires in 7 days. If you weren't expecting this, you can ignore this email."),
    }),
  };
}

/** Generic notification email: the title, the message, and a button into the portal. */
export function notificationTemplate({ firstName, title, body, link, lang }) {
  const L = words(lang);
  const url = link ? `${env.CLIENT_URL}${link}` : null;
  const paragraphs = String(body || "")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return {
    subject: title,
    text: `${L("Hello {name},", { name: firstName })}\n\n${title}\n\n${body || ""}${url ? `\n\n${L("Open in the portal")}: ${url}` : ""}\n\n${L("Change which emails you receive")}: ${env.CLIENT_URL}/dashboard/notifications`,
    html: layout({
      lang,
      preheader: String(body || title).slice(0, 110),
      heading: title,
      bodyHtml: `<p style="margin:0 0 12px;">${esc(L("Hello {name},", { name: firstName }))}</p>${paragraphs}`,
      cta: url ? { label: L("Open in the portal"), url } : undefined,
      footnote: L("You're getting this email because of your notification settings. You can change what you receive at {url}", { url: `${env.CLIENT_URL}/dashboard/notifications` }),
    }),
  };
}
