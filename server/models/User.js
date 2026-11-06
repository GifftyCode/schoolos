import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { ALL_ROLES } from "../utils/roles.js";
import { env } from "../config/env.js";
import { requiresTwoFactor } from "../utils/twoFactorPolicy.js";

// User = the auth identity. Role-specific detail (Student, Parent, Teacher, Staff
// profiles) live in their own collections and reference User by _id. This keeps
// login/auth logic identical for every role while letting each role's profile
// grow independently (a Student profile has very different fields to a Teacher).
const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ALL_ROLES, required: true, index: true },
    phone: { type: String, trim: true },
    avatarUrl: { type: String },
    /** Interface language the person chose (a code from the client's list). Unset = follow the browser. */
    language: { type: String, enum: ["en", "fr"] },

    isActive: { type: Boolean, default: true },
    isEmailVerified: { type: Boolean, default: false },

    lastLoginAt: { type: Date },
    /** Set when the person's identity was erased on request; the account is closed for good. */
    erasedAt: { type: Date },

    // Brute-force protection: consecutive failures lock the account briefly.
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },

    // Hashed refresh tokens currently valid for this user (supports multiple
    // devices; each login adds one, each logout/rotate removes one).
    refreshTokens: [{ type: String, select: false }],

    // Hashes of refresh tokens that were already swapped for a new one, kept briefly to spot a stolen token being replayed.
    rotatedTokens: { type: [{ hash: String, at: Date, _id: false }], select: false },

    // Two-factor sign-in (authenticator app). Secrets are encrypted (utils/secretBox.js) and never leave the server.
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorEnabledAt: { type: Date },
    twoFactorSecret: { type: String, select: false },
    twoFactorPending: { type: String, select: false }, // set while someone is scanning the QR code, before they confirm
    twoFactorBackup: { type: [String], select: false }, // hashes of unused one-time backup codes
    twoFactorLastStep: { type: Number, select: false }, // the last 30-second step accepted, so a code can't be used twice

    emailVerificationToken: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },

    // Secret in the personal calendar-subscription URL (calendar apps can't send auth headers).
    calendarFeedToken: { type: String, select: false, index: true, sparse: true },

    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1 });

userSchema.pre("save", async function hashPassword(next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, env.BCRYPT_ROUNDS);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshTokens;
  delete obj.rotatedTokens;
  obj.twoFactor = { enabled: Boolean(this.twoFactorEnabled), required: requiresTwoFactor(this) };
  for (const k of ["twoFactorEnabled", "twoFactorEnabledAt", "twoFactorSecret", "twoFactorPending", "twoFactorBackup", "twoFactorLastStep"]) delete obj[k];
  delete obj.failedLoginAttempts;
  delete obj.lockUntil;
  delete obj.emailVerificationToken;
  delete obj.emailVerificationExpires;
  delete obj.calendarFeedToken;
  delete obj.passwordResetToken;
  delete obj.passwordResetExpires;
  return obj;
};

export default mongoose.model("User", userSchema);
