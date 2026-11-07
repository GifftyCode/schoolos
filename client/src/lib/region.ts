// How this school writes dates, money and numbers. It's loaded once when the app opens (see RegionGate); until then,
// and if it can't be loaded, the last known profile is used, so nothing ever shows blank.

export interface Region { country: string; countryName: string; locale: string; timezone: string; dial: string | null; currency: string }

const DEFAULT: Region = { country: "NG", countryName: "Nigeria", locale: "en-NG", timezone: "Africa/Lagos", dial: "234", currency: "NGN" };
const KEY = "ih-region";

let current: Region = (() => {
  try { const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Region | null; if (saved?.locale && saved.timezone && saved.currency) return saved; } catch { /* use the default */ }
  return DEFAULT;
})();

export const getRegion = (): Region => current;

// Dates, money and numbers are written for the language someone reads the app in (French readers get French month
// names), unless the school's own locale is already that language. See lib/i18n.
let uiLanguage = "en";
export const setUiLanguage = (code: string): void => { uiLanguage = code; };
export const displayLocale = (): string => (uiLanguage === "fr" && !current.locale.startsWith("fr") ? "fr" : current.locale);

export function setRegion(next: Region): void {
  current = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* remembering it is only a convenience */ }
  if (typeof document !== "undefined") document.documentElement.lang = next.locale;
}

/** The currency's own symbol in this school's locale, e.g. ₦, £, $, GH₵. */
export function currencySymbol(currency = current.currency): string {
  try { return new Intl.NumberFormat(current.locale, { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency; } catch { return currency; }
}

/** Test helper: back to the built-in profile. */
export const resetRegion = (): void => { current = DEFAULT; };
