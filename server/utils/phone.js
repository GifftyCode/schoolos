/**
 * Normalises a phone number for SMS delivery. Nigerian numbers are by far the
 * common case, so local formats are accepted:
 *   0803 123 4567 · 803-123-4567 · +234 803 123 4567 · 2348031234567
 * all become "2348031234567" (international, no "+", as SMS gateways expect).
 * Other countries are accepted when written in international form (+44…).
 * @returns {string|null} digits, or null when it isn't a plausible number.
 */
export function normalizePhone(raw) {
  if (raw === null || raw === undefined) return null;
  const input = String(raw).trim();
  const international = input.startsWith("+") || input.startsWith("00");
  const digits = input.replace(/\D/g, "");
  if (!digits) return null;

  if (international) {
    const d = input.startsWith("00") ? digits.slice(2) : digits;
    if (d.startsWith("234")) return /^234[789]\d{9}$/.test(d) ? d : null;
    return /^[1-9]\d{7,14}$/.test(d) ? d : null;
  }
  if (/^234[789]\d{9}$/.test(digits)) return digits;
  if (/^0[789]\d{9}$/.test(digits)) return `234${digits.slice(1)}`;
  if (/^[789]\d{9}$/.test(digits)) return `234${digits}`;
  return null;
}
