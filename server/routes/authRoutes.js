import { Router } from "express";
import { env } from "../config/env.js";
import rateLimit from "express-rate-limit";
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  changePassword,
  setLanguage,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
} from "../controllers/authController.js";
import { validate } from "../middleware/validate.js";
import { protect, authorize } from "../middleware/auth.js";
import { ROLES } from "../utils/roles.js";
import * as twoFactor from "../controllers/twoFactorController.js";
import * as tf from "../validators/twoFactorValidators.js";
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  setLanguageSchema,
} from "../validators/authValidators.js";

const router = Router();

// Email-sending endpoints get a tighter limit so they can't be used to spam inboxes.
const mailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.MAIL_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Try again later." },
});

// Slow down brute-force login/register attempts without affecting normal use.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Try again shortly." },
});

// Two-factor sign-in. `verify` is the second step of signing in; the rest are for people already signed in.
router.post("/2fa/verify", authLimiter, validate(tf.verifyLoginSchema), twoFactor.verifyLogin);
router.get("/2fa/status", protect, twoFactor.status);
router.post("/2fa/setup", protect, authLimiter, twoFactor.setup);
router.post("/2fa/enable", protect, authLimiter, validate(tf.enableSchema), twoFactor.enable);
router.post("/2fa/disable", protect, authLimiter, validate(tf.disableSchema), twoFactor.disable);
router.post("/2fa/backup-codes", protect, authLimiter, validate(tf.backupSchema), twoFactor.renewBackupCodes);
router.post("/2fa/reset/:userId", protect, authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN), twoFactor.resetFor);

router.post("/register", authLimiter, validate(registerSchema), register);
router.post("/login", authLimiter, validate(loginSchema), login);
router.post("/forgot-password", mailLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", authLimiter, validate(resetPasswordSchema), resetPassword);
router.post("/verify-email", authLimiter, validate(verifyEmailSchema), verifyEmail);
router.post("/resend-verification", protect, mailLimiter, resendVerification);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", protect, getMe);
router.put("/language", protect, validate(setLanguageSchema), setLanguage);
router.post("/change-password", protect, validate(changePasswordSchema), changePassword);

export default router;
