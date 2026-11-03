import jwt from "jsonwebtoken";
import crypto from "crypto";

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role },
    process.env.JWT_ACCESS_SECRET,
    { algorithm: "HS256", expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m" }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { algorithm: "HS256", expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] });
}

// We store a hash of each refresh token server-side (never the raw token),
// so a leaked DB doesn't hand out usable tokens, and we can revoke individual
// sessions on logout.
export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// One-time links (password reset, email verification): the raw token goes in
// the email, only its hash is stored, so a leaked DB can't be used to reset
// anyone's password.
export function generateOneTimeToken() {
  const raw = crypto.randomBytes(32).toString("hex");
  return { raw, hash: hashToken(raw) };
}
