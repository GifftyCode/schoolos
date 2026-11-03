import { env, isProd } from "../config/env.js";
import { ROLES } from "./roles.js";

// People whose accounts can move money, change pay or see everyone's records must use a second step.
export const TWO_FACTOR_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.HR_MANAGER];

// Read at call time (not frozen at boot) so tests can switch it.
export const enforcementOn = () => (process.env.TWO_FACTOR_ENFORCEMENT || env.TWO_FACTOR_ENFORCEMENT || (isProd ? "required" : "optional")) === "required";
export const requiresTwoFactor = (user) => enforcementOn() && TWO_FACTOR_ROLES.includes(user.role);
/** Signed in with a password but not yet set up: they may use only the security screens until they have. */
export const needsTwoFactorSetup = (user) => requiresTwoFactor(user) && !user.twoFactorEnabled;
