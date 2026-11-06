import "dotenv/config";
import { z } from "zod";

// Validated once at boot. A missing or weak secret should stop the server
// immediately with a readable message, not surface later as a vague 500.
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1, "MONGO_URI is required"),
    JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
    JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
    CLIENT_URL: z.string().url().default("http://localhost:5173"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    // Request limits per IP per window (tests raise these; production keeps the defaults).
    // Per signed-in person per 15 minutes (a busy page makes several calls and some poll every minute)...
    API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1500),
    // ...and per internet address for people who aren't signed in.
    API_ANON_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
    // Sign-in attempts per address per 15 minutes. A whole school shares one address, so this is generous; each
    // account is also locked after repeated failures, which is what actually stops password guessing.
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    MAIL_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(8),
    // Public base URL of the API, used in calendar subscription links (defaults to the request host).
    PUBLIC_API_URL: z.string().url().optional(),
    // The public website's address (e.g. https://www.ivoryhall.edu.ng), used for canonical links and the sitemap. Defaults to the request host.
    PUBLIC_SITE_URL: z.string().url().optional(),
    // bcrypt work factor. Keep 12+ in production; tests lower it for speed.
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    // Background delivery of emails and SMS (the outbox worker and the daily scheduler).
    WORKERS_ENABLED: z.enum(["true", "false"]).optional(),
    OUTBOX_INTERVAL_MS: z.coerce.number().int().min(1000).default(10_000),
    // SMS: "log" (default; prints instead of sending) or "termii" (Nigeria). More drivers slot into services/sms.js.
    SMS_DRIVER: z.enum(["log", "termii", "twilio"]).default("log"),
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_FROM: z.string().optional(), // a Twilio number (+14155550100) or an approved alphanumeric sender name
    TERMII_API_KEY: z.string().optional(),
    TERMII_SENDER_ID: z.string().default("IvoryHall"),
    // Online card/bank payments (Paystack). Without a secret key, online payment is simply switched off.
    PAYSTACK_SECRET_KEY: z.string().optional(),
    PAYSTACK_BASE_URL: z.string().url().default("https://api.paystack.co"),
    // Encrypts people's authenticator secrets in the database. Required in production; keep it separate from the JWT
    // secrets so rotating those never breaks two-factor.
    TWO_FACTOR_KEY: z.string().min(32, "TWO_FACTOR_KEY must be at least 32 characters").optional(),
    // "required": admins, finance and HR must set up two-factor before using anything else (default in production).
    // "optional": everyone may choose (default elsewhere).
    TWO_FACTOR_ENFORCEMENT: z.enum(["required", "optional"]).optional(),
    // WhatsApp (Meta's WhatsApp Business Cloud API). "log" prints instead of sending. The template is the one message
    // layout Meta approved for this school: see docs/DEPLOYMENT.md for its exact wording.
    WHATSAPP_DRIVER: z.enum(["log", "meta"]).default("log"),
    WHATSAPP_ACCESS_TOKEN: z.string().optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
    WHATSAPP_APP_SECRET: z.string().optional(), // verifies that webhook calls really come from Meta
    WHATSAPP_VERIFY_TOKEN: z.string().optional(), // a password you choose when subscribing the webhook in Meta's dashboard
    WHATSAPP_TEMPLATE_NAME: z.string().default("school_update"),
    WHATSAPP_TEMPLATE_LANG: z.string().default("en"),
    WHATSAPP_API_VERSION: z.string().default("v21.0"),
    LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().positive().default(15),
    STORAGE_DRIVER: z.enum(["local", "cloudinary"]).optional(),
    CLOUDINARY_URL: z.string().optional(),
    CLOUDINARY_FOLDER: z.string().default("ivory-hall"),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("Ivory Hall <onboarding@resend.dev>"),
    SCHOOL_NAME: z.string().default("Ivory Hall International School"),
    DEFAULT_CURRENCY: z.string().default("NGN"),
    // Where the school is. One school per deployment, so these are set once: dates, times, phone numbers and number
    // formats all follow them. See docs/DEPLOYMENT.md, "Setting up for another country".
    SCHOOL_COUNTRY: z.string().length(2, "SCHOOL_COUNTRY is a 2-letter country code, e.g. NG, GH, KE, ZA, GB, US").transform((s) => s.toUpperCase()).default("NG"),
    SCHOOL_LOCALE: z.string().optional(), // e.g. en-GB. Defaults to English as written in the school's country.
    DEFAULT_TIMEZONE: z.string().default("Africa/Lagos"),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== "production") return;
    const weak = /change_this|secret|password/i;
    for (const key of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) {
      if (weak.test(v[key]) || v[key].length < 32) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} must be a random string of 32+ characters in production`,
        });
      }
    }
    if (!v.TWO_FACTOR_KEY) {
      ctx.addIssue({ code: "custom", path: ["TWO_FACTOR_KEY"], message: "TWO_FACTOR_KEY is required in production (a random string of 32+ characters, separate from the JWT secrets)" });
    }
    if (!v.CLIENT_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", path: ["CLIENT_URL"], message: "CLIENT_URL must be an https:// address in production (cookies and card payments depend on it)" });
    }
    if (v.JWT_ACCESS_SECRET === v.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_REFRESH_SECRET"],
        message: "Access and refresh secrets must differ",
      });
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  // logger isn't available yet (it depends on env), so write directly.
  console.error(`\n[env] Invalid environment configuration:\n${lines.join("\n")}\n`);
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export const isProd = env.NODE_ENV === "production";
