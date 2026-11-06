import { env } from "./env.js";

// What changes from one country to the next, in one place. The mobile pattern describes the number AFTER the country
// code is removed; `trunk` is the leading digit people dial for a local call and drop for an international one.
export const COUNTRIES = {
  NG: { name: "Nigeria", dial: "234", mobile: /^[789]\d{9}$/, trunk: "0" },
  GH: { name: "Ghana", dial: "233", mobile: /^[235]\d{8}$/, trunk: "0" },
  KE: { name: "Kenya", dial: "254", mobile: /^[17]\d{8}$/, trunk: "0" },
  ZA: { name: "South Africa", dial: "27", mobile: /^[6-8]\d{8}$/, trunk: "0" },
  UG: { name: "Uganda", dial: "256", mobile: /^7\d{8}$/, trunk: "0" },
  TZ: { name: "Tanzania", dial: "255", mobile: /^[67]\d{8}$/, trunk: "0" },
  GB: { name: "United Kingdom", dial: "44", mobile: /^7\d{9}$/, trunk: "0" },
  IE: { name: "Ireland", dial: "353", mobile: /^8\d{8}$/, trunk: "0" },
  US: { name: "United States", dial: "1", mobile: /^[2-9]\d{9}$/, trunk: "" },
  CA: { name: "Canada", dial: "1", mobile: /^[2-9]\d{9}$/, trunk: "" },
  AE: { name: "United Arab Emirates", dial: "971", mobile: /^5\d{8}$/, trunk: "0" },
  IN: { name: "India", dial: "91", mobile: /^[6-9]\d{9}$/, trunk: "0" },
  AU: { name: "Australia", dial: "61", mobile: /^4\d{8}$/, trunk: "0" },
};

const validLocale = (l) => { try { return Intl.DateTimeFormat.supportedLocalesOf([l]).length > 0; } catch { return false; } };

/** Builds the regional profile from settings. Pure, so it can be tested for any country. */
export function regionFor({ country = "NG", locale, timezone = "Africa/Lagos" } = {}) {
  const code = String(country).toUpperCase();
  const known = COUNTRIES[code];
  const wanted = locale || `en-${code}`;
  return {
    country: code,
    countryName: known?.name ?? code,
    known: Boolean(known),
    dial: known?.dial ?? null,
    locale: validLocale(wanted) ? wanted : "en-GB", // English as written in that country, falling back to day-first British
    timezone,
  };
}

export const REGION = Object.freeze(regionFor({ country: env.SCHOOL_COUNTRY, locale: env.SCHOOL_LOCALE, timezone: env.DEFAULT_TIMEZONE }));
