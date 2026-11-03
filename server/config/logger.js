import pino from "pino";
import { env, isProd } from "./env.js";

// Structured JSON logs in production (ready for any log shipper), readable
// output in development. Sensitive fields are redacted everywhere.
export const logger = pino({
  level: env.LOG_LEVEL || (env.NODE_ENV === "test" ? "silent" : isProd ? "info" : "debug"),
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.token",
      "*.refreshToken",
      "*.accessToken",
      "req.headers['x-paystack-signature']",
    ],
    censor: "[redacted]",
  },
  ...(isProd
    ? {}
    : { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } } }),
});
