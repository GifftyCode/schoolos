import type { Role } from "@/utils/roles";

export interface User {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  phone?: string;
  avatarUrl?: string;
  isActive: boolean;
  isEmailVerified: boolean;
  lastLoginAt?: string;
  createdAt: string;
  /** Whether they use two-factor sign-in, and whether their role must. */
  twoFactor?: { enabled: boolean; required: boolean };
  /** Interface language they chose, if any. */
  language?: string;
}

export interface Session {
  user: User;
  accessToken: string;
}

/** What signing in with a password returns: a session, or a request for the second step. */
export interface TwoFactorChallenge { twoFactorRequired: true; challengeToken: string }
export type LoginResult = Session | TwoFactorChallenge;
export const needsSecondStep = (r: LoginResult): r is TwoFactorChallenge => "twoFactorRequired" in r;
