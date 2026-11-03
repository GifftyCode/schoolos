import crypto from "node:crypto";

// Time-based one-time passwords (RFC 6238, the standard Google Authenticator, Microsoft Authenticator, Authy and
// 1Password all speak). Built on Node's crypto so there is nothing extra to trust or keep patched.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;
export const DIGITS = 6;

export function base32Encode(buf) {
  let bits = "", out = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}

export function base32Decode(str) {
  let bits = "";
  for (const c of String(str).replace(/[\s=-]/g, "").toUpperCase()) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw new Error("Not a valid secret");
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export const generateSecret = () => base32Encode(crypto.randomBytes(20)); // 160 bits, as the RFC recommends

export function hotp(secret, counter, digits = DIGITS) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 10 ** digits).padStart(digits, "0");
}

export const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP_SECONDS);
export const totpAt = (secret, ms = Date.now()) => hotp(secret, stepAt(ms));

/**
 * Checks a 6-digit code, allowing one step either side for clock drift between the phone and the server.
 * Returns the step that matched (so the caller can refuse to accept the same step twice), or null.
 */
export function verifyTotp(secret, code, { now = Date.now(), window = 1 } = {}) {
  const given = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return null;
  const current = stepAt(now);
  let match = null;
  for (let s = current - window; s <= current + window; s++) {
    const a = Buffer.from(hotp(secret, s)), b = Buffer.from(given);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) match = s; // no early exit: same time whatever the digit
  }
  return match;
}

export const otpauthUri = ({ secret, account, issuer }) =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
