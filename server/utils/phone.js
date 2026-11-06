import { COUNTRIES, REGION } from "../config/region.js";

/**
 * Normalises a phone number for SMS and WhatsApp delivery. People type numbers the way they dial them at home, so
 * local formats for the school's own country are accepted (for Nigeria: 0803 123 4567 · 803-123-4567 · +234 803 123 4567
 * · 2348031234567) and all become digits in international form without "+", as messaging gateways expect.
 * Numbers from other countries are accepted when written in international form (+44…).
 * @param raw what the person typed
 * @param country the school's country code (defaults to this deployment's)
 * @returns {string|null} digits, or null when it isn't a plausible number.
 */
export function normalizePhone(raw, country = REGION.country) {
  if (raw === null || raw === undefined) return null;
  const input = String(raw).trim();
  const international = input.startsWith("+") || input.startsWith("00");
  const digits = input.replace(/\D/g, "");
  if (!digits) return null;
  const home = COUNTRIES[String(country).toUpperCase()];

  if (international) {
    const d = input.startsWith("00") ? digits.slice(2) : digits;
    if (home && d.startsWith(home.dial)) return home.mobile.test(d.slice(home.dial.length)) ? d : null;
    return /^[1-9]\d{7,14}$/.test(d) ? d : null;
  }
  if (!home) return null; // an unknown country: only the international form can be trusted
  // Already with the country code, no "+": 2348031234567
  if (digits.startsWith(home.dial) && home.mobile.test(digits.slice(home.dial.length))) return digits;
  // With the leading dial-out digit: 08031234567
  if (home.trunk && digits.startsWith(home.trunk) && home.mobile.test(digits.slice(home.trunk.length))) return `${home.dial}${digits.slice(home.trunk.length)}`;
  // Just the national number: 8031234567
  if (home.mobile.test(digits)) return `${home.dial}${digits}`;
  return null;
}
