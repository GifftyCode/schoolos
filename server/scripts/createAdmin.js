// Creates (or promotes) the first super admin without touching the database
// by hand.
//
//   npm run create-admin -- --email head@school.ng --first Ada --last Obi
//   npm run create-admin -- --email head@school.ng --first Ada --last Obi --password 'S0me-Strong-Pass'
//
// If --password is omitted, a strong random one is generated and printed once.
import crypto from "crypto";
import { env } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import User from "../models/User.js";
import { ROLES } from "../utils/roles.js";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const email = arg("email")?.trim().toLowerCase();
const firstName = arg("first")?.trim();
const lastName = arg("last")?.trim();
let password = arg("password");

if (!email || !firstName || !lastName) {
  console.error("Usage: npm run create-admin -- --email <email> --first <name> --last <name> [--password <pw>]");
  process.exit(1);
}
if (password && password.length < 8) {
  console.error("Password must be at least 8 characters.");
  process.exit(1);
}

await connectDB();

const generated = !password;
if (generated) password = crypto.randomBytes(12).toString("base64url");

const existing = await User.findOne({ email });
if (existing) {
  if (existing.role === ROLES.SUPER_ADMIN) {
    console.error(`${email} is already a super admin.`);
    await disconnectDB();
    process.exit(1);
  }
  existing.role = ROLES.SUPER_ADMIN;
  existing.isActive = true;
  existing.isEmailVerified = true;
  if (!generated) existing.password = password;
  await existing.save();
  console.log(`Promoted existing account ${email} to super admin.`);
} else {
  await User.create({
    firstName, lastName, email, password,
    role: ROLES.SUPER_ADMIN,
    isEmailVerified: true,
  });
  console.log(`Created super admin ${email} for ${env.SCHOOL_NAME}.`);
}
if (generated && !existing) {
  console.log(`Temporary password (shown once, change it after first login): ${password}`);
}

await disconnectDB();
