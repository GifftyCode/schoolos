import User from "../models/User.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  generateOneTimeToken,
  signChallengeToken,
} from "../utils/tokens.js";
import { sendEmail } from "../services/emailService.js";
import {
  verifyEmailTemplate,
  resetPasswordTemplate,
  passwordChangedTemplate,
} from "../services/emailTemplates.js";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;

// Stores a fresh verification token and emails the link. Failures are
// swallowed by sendEmail so signup never breaks on a mail outage.
async function sendVerificationEmail(user) {
  const { raw, hash } = generateOneTimeToken();
  await User.findByIdAndUpdate(user._id, {
    emailVerificationToken: hash,
    emailVerificationExpires: new Date(Date.now() + VERIFY_TTL_MS),
  });
  const { subject, html, text } = verifyEmailTemplate({ firstName: user.firstName, token: raw, lang: user.language });
  await sendEmail({ to: user.email, subject, html, text });
}

const REFRESH_COOKIE_NAME = "refreshToken";
// Two tabs can legitimately refresh with the same cookie a moment apart; only a replay after this is treated as theft.
const REUSE_GRACE_MS = 30_000;

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: "/api/auth", // only sent to auth endpoints
  };
}

// Appends the new refresh token hash atomically — $push with $slice caps
// the array at the last 10 entries in the SAME atomic operation. This is
// deliberately NOT a read-modify-save (user.refreshTokens.push(...); await
// user.save()): two concurrent requests for the same user (e.g. a page
// double-mounting in dev, or two tabs) would both load the same document
// version and the second save() would throw a Mongoose VersionError. An
// atomic update has no such race — MongoDB serializes it at the document level.
export async function issueTokens(user, res) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  await User.findByIdAndUpdate(user._id, {
    $push: { refreshTokens: { $each: [hashToken(refreshToken)], $slice: -10 } },
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());
  return accessToken;
}

// POST /api/auth/register  (public — parents only, see authValidators.js)
export const register = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, phone, role, language } = req.body;

  const existing = await User.findOne({ email });
  if (existing) throw ApiError.conflict("An account with this email already exists");

  const user = await User.create({ firstName, lastName, email, password, phone, role, language });
  const accessToken = await issueTokens(user, res);
  await sendVerificationEmail(user);

  res.status(201).json({
    success: true,
    message: "Account created",
    data: { user: user.toSafeJSON(), accessToken },
  });
});

// POST /api/auth/login
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select(
    "+password +refreshTokens +failedLoginAttempts +lockUntil"
  );

  if (user?.lockUntil && user.lockUntil > new Date()) {
    const minutes = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new ApiError(423, `Too many failed attempts. Try again in ${minutes} minute(s).`);
  }

  if (!user || !(await user.comparePassword(password))) {
    if (user) {
      // Atomic increment; lock once the threshold is reached.
      const updated = await User.findByIdAndUpdate(
        user._id,
        { $inc: { failedLoginAttempts: 1 } },
        { new: true }
      ).select("+failedLoginAttempts");
      if (updated.failedLoginAttempts >= env.LOGIN_MAX_ATTEMPTS) {
        await User.findByIdAndUpdate(user._id, {
          $set: { lockUntil: new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60000), failedLoginAttempts: 0 },
        });
      }
    }
    throw ApiError.unauthorized("Incorrect email or password");
  }
  if (!user.isActive) {
    throw ApiError.forbidden("This account has been deactivated. Contact the school office.");
  }

  // Password was right. If they use two-factor, stop here: no session until they also give a code.
  if (user.twoFactorEnabled) {
    req.auditActor = user;
    res.locals.auditAction = "auth.login_password_ok";
    return res.json({ success: true, message: "Enter your two-factor code", data: { twoFactorRequired: true, challengeToken: signChallengeToken(user) } });
  }

  await User.findByIdAndUpdate(user._id, {
    $set: { lastLoginAt: new Date(), failedLoginAttempts: 0 },
    $unset: { lockUntil: 1 },
  });
  const accessToken = await issueTokens(user, res);
  req.auditActor = user;

  res.json({
    success: true,
    message: "Logged in",
    data: { user: user.toSafeJSON(), accessToken },
  });
});

// POST /api/auth/refresh — reads httpOnly cookie, rotates the refresh token
export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) throw ApiError.unauthorized("No refresh session found");

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });
    throw ApiError.unauthorized("Session expired, please log in again");
  }

  const user = await User.findById(payload.sub).select("+refreshTokens +rotatedTokens");
  const tokenHash = hashToken(token);
  if (!user || !user.refreshTokens.includes(tokenHash)) {
    // A token that was already swapped for a new one, shown again after the grace window, means a copy of it
    // exists somewhere it shouldn't. End every session for that person so the thief and the owner both have to sign in again.
    const spent = user?.rotatedTokens?.find((t) => t.hash === tokenHash);
    if (spent && Date.now() - new Date(spent.at).getTime() > REUSE_GRACE_MS) {
      await User.findByIdAndUpdate(user._id, { $set: { refreshTokens: [], rotatedTokens: [] } });
      req.auditActor = user;
      req.log?.warn({ userId: String(user._id) }, "[auth] refresh token reuse detected: all sessions revoked");
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });
    throw ApiError.unauthorized("Session no longer valid, please log in again");
  }

  // Rotate: atomically remove the used refresh token (remembering it briefly for the check above), then issue a fresh
  // pair (issueTokens does its own atomic $push — see comment there).
  await User.findByIdAndUpdate(user._id, {
    $pull: { refreshTokens: tokenHash },
    $push: { rotatedTokens: { $each: [{ hash: tokenHash, at: new Date() }], $slice: -10 } },
  });
  const accessToken = await issueTokens(user, res);

  res.json({ success: true, data: { user: user.toSafeJSON(), accessToken } });
});

// POST /api/auth/logout
export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (token) {
    const tokenHash = hashToken(token);
    try {
      const payload = verifyRefreshToken(token);
      await User.findByIdAndUpdate(payload.sub, {
        $pull: { refreshTokens: tokenHash },
      });
      req.auditActor = await User.findById(payload.sub).select("firstName lastName role");
    } catch {
      /* token already invalid/expired — nothing to clean up */
    }
  }
  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });
  res.json({ success: true, message: "Logged out" });
});

// GET /api/auth/me
export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: req.user.toSafeJSON() } });
});

// PUT /api/auth/language — remember the interface language so it follows the person to any device
export const setLanguage = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { language: req.body.language } }, { new: true });
  res.json({ success: true, data: { user: user.toSafeJSON() } });
});

// POST /api/auth/change-password
export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select("+password +refreshTokens");

  if (!(await user.comparePassword(currentPassword))) {
    throw ApiError.badRequest("Current password is incorrect");
  }

  user.password = newPassword;
  user.refreshTokens = []; // force re-login on all other devices
  await user.save();

  const mail = passwordChangedTemplate({ firstName: user.firstName, lang: user.language });
  await sendEmail({ to: user.email, ...mail });

  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });
  res.json({ success: true, message: "Password changed. Please log in again." });
});

// POST /api/auth/forgot-password
// Always answers the same way, so the endpoint can't be used to discover
// which emails have accounts.
export const forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (user && user.isActive) {
    const { raw, hash } = generateOneTimeToken();
    await User.findByIdAndUpdate(user._id, {
      passwordResetToken: hash,
      passwordResetExpires: new Date(Date.now() + RESET_TTL_MS),
    });
    const mail = resetPasswordTemplate({ firstName: user.firstName, token: raw, lang: user.language });
    await sendEmail({ to: user.email, ...mail });
  }
  res.json({
    success: true,
    message: "If an account exists for that email, a reset link has been sent.",
  });
});

// POST /api/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const user = await User.findOne({
    passwordResetToken: hashToken(token),
    passwordResetExpires: { $gt: new Date() },
  }).select("+refreshTokens +passwordResetToken +passwordResetExpires");

  if (!user) throw ApiError.badRequest("This reset link is invalid or has expired");

  user.password = password;
  user.refreshTokens = []; // sign out every device
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.isEmailVerified = true; // they proved control of the inbox
  await user.save();

  const mail = passwordChangedTemplate({ firstName: user.firstName, lang: user.language });
  await sendEmail({ to: user.email, ...mail });

  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });
  res.json({ success: true, message: "Password updated. You can now sign in." });
});

// POST /api/auth/verify-email
export const verifyEmail = asyncHandler(async (req, res) => {
  const user = await User.findOneAndUpdate(
    {
      emailVerificationToken: hashToken(req.body.token),
      emailVerificationExpires: { $gt: new Date() },
    },
    {
      $set: { isEmailVerified: true },
      $unset: { emailVerificationToken: 1, emailVerificationExpires: 1 },
    }
  );
  if (!user) throw ApiError.badRequest("This verification link is invalid or has expired");
  res.json({ success: true, message: "Email verified" });
});

// POST /api/auth/resend-verification  (logged in)
export const resendVerification = asyncHandler(async (req, res) => {
  if (req.user.isEmailVerified) {
    return res.json({ success: true, message: "Your email is already verified" });
  }
  await sendVerificationEmail(req.user);
  res.json({ success: true, message: "Verification email sent" });
});
