import mongoose from "mongoose";
import { beforeAll, afterAll, afterEach } from "vitest";
import { clearAllCaches } from "../utils/ttlCache.js";

// Must be set before any app module imports config/env.js.
process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.TEST_MONGO_URI;
process.env.JWT_ACCESS_SECRET = "test-access-secret-0123456789abcdef";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-0123456789abcdef";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.RESEND_API_KEY = "";
process.env.CLOUDINARY_URL = "";
process.env.STORAGE_DRIVER = "local";
process.env.LOGIN_MAX_ATTEMPTS = "3";
process.env.PAYSTACK_SECRET_KEY = "sk_test_unit_tests";
process.env.TWO_FACTOR_KEY = "test-two-factor-key-0123456789abcdefghij";
process.env.TWO_FACTOR_ENFORCEMENT = "optional"; // suites that exercise enforcement switch it on themselves
process.env.WHATSAPP_DRIVER = "meta"; // tests stub fetch; nobody has WhatsApp turned on unless a test opts them in
process.env.WHATSAPP_ACCESS_TOKEN = "test-whatsapp-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "1234567890";
process.env.WHATSAPP_APP_SECRET = "test-whatsapp-app-secret";
process.env.WHATSAPP_VERIFY_TOKEN = "test-verify-token";
process.env.TWILIO_ACCOUNT_SID = "ACtest0123456789";
process.env.TWILIO_AUTH_TOKEN = "twilio-test-token";
process.env.TWILIO_FROM = "+15005550006";
process.env.BCRYPT_ROUNDS = "4"; // fast hashing; production keeps 12
process.env.WORKERS_ENABLED = "false"; // tests run the outbox and scheduler explicitly
// Tests log in constantly from one IP; production limits stay at their defaults.
process.env.API_RATE_LIMIT_MAX = "100000";
process.env.API_ANON_RATE_LIMIT_MAX = "100000";
process.env.AUTH_RATE_LIMIT_MAX = "100000";
process.env.MAIL_RATE_LIMIT_MAX = "100000";

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI);
});

afterEach(async () => {
  clearAllCaches(); // cached summaries must never leak from one test into the next
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
});
