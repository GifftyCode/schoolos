import { verifyAccessToken } from "../utils/tokens.js";
import { ApiError } from "../utils/ApiError.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { needsTwoFactorSetup } from "../utils/twoFactorPolicy.js";

// Verifies the access token and attaches req.user (safe, no password/tokens).
// Every module (students, finance, attendance...) puts `protect` first on
// any route that touches real data — nothing is ever left open by accident.
export const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  const token = header && header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) throw ApiError.unauthorized("No access token provided");

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized("Invalid or expired access token");
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    throw ApiError.unauthorized("Account not found or deactivated");
  }

  // Admins, finance and HR must finish setting up two-factor before anything else works. Only the sign-in and
  // security routes stay open so they can do exactly that.
  if (needsTwoFactorSetup(user) && !req.originalUrl.startsWith("/api/auth/")) {
    throw new ApiError(403, "Set up two-factor sign-in to continue", { code: "TWO_FACTOR_SETUP_REQUIRED" });
  }

  req.user = user; // full mongoose doc (controllers may need to save it)
  next();
});

// Usage: router.post('/', protect, authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), handler)
// Authorization is ALWAYS re-checked server-side like this — the frontend
// hiding a button is a UX nicety, never the actual security boundary.
export const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!allowedRoles.includes(req.user.role)) {
    throw ApiError.forbidden(
      `Role '${req.user.role}' is not permitted to perform this action`
    );
  }
  next();
};
