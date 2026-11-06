import { REGION } from "../config/region.js";

// Bank account numbers look different in every country. Nigeria's NUBAN is exactly ten digits, which is checked
// strictly; elsewhere (account numbers, IBANs) any 4 to 34 letters and digits are accepted, since the bank will reject
// a wrong one anyway.
export function isValidAccountNumber(value, country = REGION.country) {
  const v = String(value ?? "").replace(/[\s-]/g, "");
  return country === "NG" ? /^\d{10}$/.test(v) : /^[A-Za-z0-9]{4,34}$/.test(v);
}

export const accountNumberHint = (country = REGION.country) => (country === "NG" ? "Nigerian account numbers have 10 digits" : "Enter the account number or IBAN, 4 to 34 letters and digits");
