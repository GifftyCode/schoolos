import { verifyAccessToken } from "./tokens.js";

/**
 * Who a request counts against for rate limiting.
 *
 * Signed-in people are counted one by one, so fifty teachers behind the school's single internet address don't
 * share one allowance and lock each other out in the morning rush. Anyone not signed in (or with a bad token) is
 * counted by address, with a tighter limit, so a forged token can't buy a bigger allowance.
 */
export function rateIdentity(req) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      return { key: `u:${verifyAccessToken(header.slice(7)).sub}`, signedIn: true };
    } catch { /* fall through: counted by address */ }
  }
  return { key: `ip:${req.ip}`, signedIn: false };
}
