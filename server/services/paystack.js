import crypto from "crypto";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { ApiError } from "../utils/ApiError.js";

// A thin client for the parts of Paystack the school needs. Everything money-related is verified
// with Paystack's own API or an HMAC signature; we never trust a browser redirect.
const TIMEOUT_MS = 15_000;

export const isPaystackConfigured = () => Boolean(env.PAYSTACK_SECRET_KEY);

async function call(path, { method = "GET", body } = {}) {
  if (!isPaystackConfigured()) throw new ApiError(503, "Online payment isn't set up for this school yet");
  let res;
  try {
    res = await fetch(`${env.PAYSTACK_BASE_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.error({ err: err.message, path }, "[paystack] request failed");
    throw new ApiError(502, "We couldn't reach the payment provider. Please try again in a moment.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) {
    logger.warn({ status: res.status, message: json.message, path }, "[paystack] rejected");
    throw new ApiError(res.status >= 500 ? 502 : 400, json.message || "The payment provider refused this request");
  }
  return json.data;
}

/** Start a payment. `amount` is in the major unit (naira, cedis, rand, shillings); Paystack wants the minor unit (kobo, pesewas, cents). */
export const initializeTransaction = ({ email, amount, currency, reference, callbackUrl, metadata }) =>
  call("/transaction/initialize", {
    method: "POST",
    body: { email, amount: toMinor(amount), currency, reference, callback_url: callbackUrl, metadata },
  });

/** Ask Paystack what really happened to a transaction. */
export const verifyTransaction = (reference) => call(`/transaction/verify/${encodeURIComponent(reference)}`);

/** Refund all or part of a transaction back to the payer. Paystack processes it asynchronously. */
export const createRefund = ({ transaction, amount, reason }) =>
  call("/refund", { method: "POST", body: { transaction, amount: toMinor(amount), merchant_note: reason, customer_note: "Refund from the school" } });

export const toMinor = (amount) => Math.round(amount * 100);
export const fromMinor = (minor) => Math.round(minor) / 100;

/** Is this webhook really from Paystack? HMAC-SHA512 of the raw body with the secret key. */
export function isValidSignature(rawBody, signature) {
  if (!isPaystackConfigured() || !rawBody || !signature) return false;
  const expected = crypto.createHmac("sha512", env.PAYSTACK_SECRET_KEY).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
