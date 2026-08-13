import crypto from "crypto";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";

// TEMP APPROACH (documented in PROJECT_STATE.md): there is no email service
// yet, so when an admin creates a Staff/Student/Parent account here, we
// generate a password and return it once in the API response for the admin
// to relay manually. Once the Email module is built, this switches to a
// proper invite-link flow and stops returning the raw password.
export function generateTempPassword() {
  return crypto.randomBytes(6).toString("base64url"); // ~8 url-safe chars
}

// Finds an existing user by email+role, or creates a new one. Used when
// admin links a parent to a new student by email — most parents already
// have an account from self-registration, but not always.
export async function findOrCreateUserByEmail({ firstName, lastName, email, phone, role }) {
  let user = await User.findOne({ email });
  let tempPassword = null;

  if (user) {
    if (user.role !== role) {
      throw ApiError.conflict(
        `An account with this email already exists as a ${user.role.replace("_", " ")}, not ${role.replace("_", " ")}`
      );
    }
    return { user, tempPassword: null, isNew: false };
  }

  tempPassword = generateTempPassword();
  user = await User.create({ firstName, lastName, email, phone, role, password: tempPassword });
  return { user, tempPassword, isNew: true };
}
