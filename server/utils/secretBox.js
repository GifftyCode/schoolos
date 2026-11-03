import crypto from "node:crypto";
import { env } from "../config/env.js";

// Encrypts small secrets (people's authenticator keys) before they are stored, so a copy of the database alone
// can't be used to generate anyone's codes. AES-256-GCM: tampering with the stored value is detected.
const key = () => crypto.createHash("sha256").update(env.TWO_FACTOR_KEY || process.env.JWT_REFRESH_SECRET).digest();

export function seal(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function open(sealed) {
  const [v, iv, tag, ct] = String(sealed).split(":");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
