import crypto from "node:crypto";
import mongoose from "mongoose";
import QRCode from "qrcode";
import User from "../models/User.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { hashToken, verifyChallengeToken } from "../utils/tokens.js";
import { generateSecret, otpauthUri, verifyTotp } from "../utils/totp.js";
import { open, seal } from "../utils/secretBox.js";
import { requiresTwoFactor } from "../utils/twoFactorPolicy.js";
import { issueTokens } from "./authController.js";
import { getSchoolName } from "../services/twoFactor.js";

const BACKUP_COUNT = 10;
const WITH_SECRETS = "+twoFactorSecret +twoFactorPending +twoFactorBackup +twoFactorLastStep +failedLoginAttempts +lockUntil +refreshTokens";

/** Ten single-use codes like "k7m2q-9xw4d", for the day the phone is lost. Only their hashes are stored. */
function newBackupCodes() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alike characters
  const pick = (n) => Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join("");
  const codes = Array.from({ length: BACKUP_COUNT }, () => `${pick(5)}-${pick(5)}`);
  return { codes, hashes: codes.map((c) => hashToken(c)) };
}
const looksLikeBackup = (c) => /^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(String(c).trim());
const normaliseBackup = (c) => { const t = String(c).trim().toLowerCase().replace("-", ""); return `${t.slice(0, 5)}-${t.slice(5)}`; };

/**
 * Accepts either a 6-digit app code or an unused backup code. Each can only be used once:
 * app codes by remembering the last step used, backup codes by removing them. Returns true/false.
 */
async function acceptCode(user, code) {
  if (looksLikeBackup(code) && !/^\d{6}$/.test(String(code).trim())) {
    const hash = hashToken(normaliseBackup(code));
    const used = await User.updateOne({ _id: user._id, twoFactorBackup: hash }, { $pull: { twoFactorBackup: hash } }); // atomic: two tries can't both succeed
    return used.modifiedCount === 1;
  }
  const step = verifyTotp(open(user.twoFactorSecret), code);
  if (step === null || step <= (user.twoFactorLastStep ?? -1)) return false;
  const claimed = await User.updateOne({ _id: user._id, $or: [{ twoFactorLastStep: { $lt: step } }, { twoFactorLastStep: { $exists: false } }] }, { $set: { twoFactorLastStep: step } });
  return claimed.modifiedCount === 1;
}

async function failAttempt(user) {
  const updated = await User.findByIdAndUpdate(user._id, { $inc: { failedLoginAttempts: 1 } }, { new: true }).select("+failedLoginAttempts");
  if (updated.failedLoginAttempts >= env.LOGIN_MAX_ATTEMPTS) {
    await User.findByIdAndUpdate(user._id, { $set: { lockUntil: new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60000), failedLoginAttempts: 0 } });
  }
}

// POST /api/auth/2fa/verify: second step of signing in
export const verifyLogin = asyncHandler(async (req, res) => {
  let payload;
  try { payload = verifyChallengeToken(req.body.challengeToken); } catch { throw ApiError.unauthorized("That sign-in has expired. Please start again."); }
  const user = await User.findById(payload.sub).select(WITH_SECRETS);
  if (!user || !user.isActive || !user.twoFactorEnabled) throw ApiError.unauthorized("That sign-in has expired. Please start again.");
  if (user.lockUntil && user.lockUntil > new Date()) throw new ApiError(423, `Too many failed attempts. Try again in ${Math.ceil((user.lockUntil - Date.now()) / 60000)} minute(s).`);
  req.auditActor = user;

  if (!(await acceptCode(user, req.body.code))) {
    await failAttempt(user);
    throw ApiError.unauthorized("That code isn't right. Check the code in your app and try again.");
  }
  await User.findByIdAndUpdate(user._id, { $set: { lastLoginAt: new Date(), failedLoginAttempts: 0 }, $unset: { lockUntil: 1 } });
  const accessToken = await issueTokens(user, res);
  const fresh = await User.findById(user._id).select("+twoFactorBackup");
  res.json({ success: true, message: "Logged in", data: { user: fresh.toSafeJSON(), accessToken, backupCodesLeft: fresh.twoFactorBackup.length } });
});

// GET /api/auth/2fa/status
export const status = asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id).select("+twoFactorBackup");
  res.json({ success: true, data: { enabled: u.twoFactorEnabled, required: requiresTwoFactor(u), enabledAt: u.twoFactorEnabledAt ?? null, backupCodesLeft: u.twoFactorBackup?.length ?? 0 } });
});

// POST /api/auth/2fa/setup: start enrolling (shows the QR code)
export const setup = asyncHandler(async (req, res) => {
  if (req.user.twoFactorEnabled) throw ApiError.conflict("Two-factor sign-in is already on. Turn it off first to set it up again.");
  const secret = generateSecret();
  await User.updateOne({ _id: req.user._id }, { $set: { twoFactorPending: seal(secret) } });
  const issuer = await getSchoolName();
  const uri = otpauthUri({ secret, account: req.user.email, issuer });
  res.json({ success: true, data: { secret: secret.match(/.{1,4}/g).join(" "), uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 240, errorCorrectionLevel: "M" }) } });
});

// POST /api/auth/2fa/enable: confirm with the first code, then show the backup codes once
export const enable = asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id).select("+twoFactorPending");
  if (u.twoFactorEnabled) throw ApiError.conflict("Two-factor sign-in is already on.");
  if (!u.twoFactorPending) throw ApiError.badRequest("Start again: scan the QR code first.");
  const secret = open(u.twoFactorPending);
  const step = verifyTotp(secret, req.body.code);
  if (step === null) throw ApiError.badRequest("That code isn't right. Check the code in your app and try again.");
  const { codes, hashes } = newBackupCodes();
  await User.updateOne({ _id: u._id }, { $set: { twoFactorEnabled: true, twoFactorEnabledAt: new Date(), twoFactorSecret: seal(secret), twoFactorBackup: hashes, twoFactorLastStep: step }, $unset: { twoFactorPending: 1 } });
  res.json({ success: true, message: "Two-factor sign-in is on", data: { backupCodes: codes } });
});

/** Re-checks who is asking before anything sensitive: the app code (or a backup code) and, for turning off, the password. */
async function confirm(req, { password } = {}) {
  const u = await User.findById(req.user._id).select(`${WITH_SECRETS} +password`);
  if (!u.twoFactorEnabled) throw ApiError.badRequest("Two-factor sign-in isn't on.");
  if (password !== undefined && !(await u.comparePassword(password))) throw ApiError.badRequest("Your password isn't right.");
  if (!(await acceptCode(u, req.body.code))) throw ApiError.badRequest("That code isn't right. Check the code in your app and try again.");
  return u;
}

// POST /api/auth/2fa/disable
export const disable = asyncHandler(async (req, res) => {
  if (requiresTwoFactor(req.user)) throw ApiError.forbidden("Your role must keep two-factor sign-in on.");
  const u = await confirm(req, { password: req.body.password });
  await User.updateOne({ _id: u._id }, { $set: { twoFactorEnabled: false, twoFactorBackup: [] }, $unset: { twoFactorSecret: 1, twoFactorPending: 1, twoFactorLastStep: 1, twoFactorEnabledAt: 1 } });
  res.json({ success: true, message: "Two-factor sign-in is off" });
});

// POST /api/auth/2fa/backup-codes: replace the ten codes (the old ones stop working)
export const renewBackupCodes = asyncHandler(async (req, res) => {
  const u = await confirm(req);
  const { codes, hashes } = newBackupCodes();
  await User.updateOne({ _id: u._id }, { $set: { twoFactorBackup: hashes } });
  res.json({ success: true, message: "New backup codes", data: { backupCodes: codes } });
});

// POST /api/auth/2fa/reset/:userId: for someone who lost their phone AND their backup codes. Administrators only.
export const resetFor = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) throw ApiError.notFound("Person not found");
  if (String(req.params.userId) === String(req.user._id)) throw ApiError.badRequest("Ask another administrator to reset your own two-factor sign-in.");
  const target = await User.findById(req.params.userId);
  if (!target) throw ApiError.notFound("Person not found");
  await User.updateOne({ _id: target._id }, { $set: { twoFactorEnabled: false, twoFactorBackup: [], refreshTokens: [] }, $unset: { twoFactorSecret: 1, twoFactorPending: 1, twoFactorLastStep: 1, twoFactorEnabledAt: 1 } });
  res.json({ success: true, message: `Two-factor sign-in reset for ${target.firstName} ${target.lastName}. They will set it up again at their next sign-in.` });
});
