import { z } from "zod";
import { ROLES } from "../utils/roles.js";

// Public self-registration is intentionally limited to parents (everyone else
// — students, teachers, staff — is created BY an admin via the internal
// student/staff creation workflows once those modules exist, not by walking
// up to the login page). This mirrors how real schools onboard people.
export const registerSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  phone: z.string().trim().optional(),
  role: z.literal(ROLES.PARENT).optional().default(ROLES.PARENT),
  /** The language the sign-up page was shown in, so the first email is already in it. */
  language: z.enum(["en", "fr"]).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, "New password must be at least 8 characters"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is missing"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const setLanguageSchema = z.object({
  language: z.enum(["en", "fr"], { message: "Choose a supported language" }),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Verification token is missing"),
});
