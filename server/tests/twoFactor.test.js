import { describe, it, expect, beforeEach, afterEach } from "vitest";
import User from "../models/User.js";
import AuditLog from "../models/AuditLog.js";
import { auditIdle } from "../services/audit.js";
import { base32Decode, base32Encode, generateSecret, hotp, otpauthUri, stepAt, totpAt, verifyTotp } from "../utils/totp.js";
import { open, seal } from "../utils/secretBox.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer, PASSWORD } from "./helpers/factory.js";

const post = (path, body, h = {}) => api().post(`/api/auth${path}`).set(h).send(body);

/** Sets two-factor up the way a person would, returning what they'd have in their authenticator app. */
async function enrol(user, h) {
  const setup = (await post("/2fa/setup", {}, h)).body.data;
  const secret = setup.secret.replace(/\s/g, "");
  const enabled = await post("/2fa/enable", { code: totpAt(secret) }, h);
  return { secret, backup: enabled.body.data?.backupCodes, enabled };
}
const signIn = (user) => post("/login", { email: user.email, password: PASSWORD });

describe("the code maths (RFC 6238 test vectors)", () => {
  const key = base32Encode(Buffer.from("12345678901234567890"));
  it("makes the right codes for known times", () => {
    for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]]) {
      expect(totpAt(key, t * 1000)).toBe(code);
    }
    expect(hotp(key, 0)).toBe("755224"); // RFC 4226 vector
  });
  it("round-trips secrets and rejects junk", () => {
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(s))).toBe(s);
    expect(() => base32Decode("not base32!")).toThrow();
  });
  it("allows one step of clock drift, no more, and only six digits", () => {
    const t = 1_700_000_000_000;
    expect(verifyTotp(key, totpAt(key, t), { now: t })).toBe(stepAt(t));
    expect(verifyTotp(key, totpAt(key, t - 30_000), { now: t })).toBe(stepAt(t) - 1);
    expect(verifyTotp(key, totpAt(key, t + 30_000), { now: t })).toBe(stepAt(t) + 1);
    expect(verifyTotp(key, totpAt(key, t - 90_000), { now: t })).toBeNull();
    for (const bad of ["", "12345", "1234567", "abcdef", null]) expect(verifyTotp(key, bad, { now: t })).toBeNull();
  });
  it("builds the link an authenticator app reads", () => {
    expect(otpauthUri({ secret: "ABC", account: "a@b.ng", issuer: "Ivory Hall" })).toBe("otpauth://totp/Ivory%20Hall%3Aa%40b.ng?secret=ABC&issuer=Ivory%20Hall&algorithm=SHA1&digits=6&period=30");
  });
});

describe("storing secrets", () => {
  it("encrypts, and notices tampering", () => {
    const sealed = seal("JBSWY3DPEHPK3PXP");
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(open(sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(seal("x")).not.toBe(seal("x")); // fresh randomness every time
    const parts = sealed.split(":"); parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => open(parts.join(":"))).toThrow();
  });
});

describe("turning it on", () => {
  let user, h;
  beforeEach(async () => { user = await createUser(ROLES.TEACHER); h = bearer((await loginAs(user)).token); });

  it("shows a QR code and key, then needs a correct code to switch on, and gives backup codes once", async () => {
    const setup = (await post("/2fa/setup", {}, h)).body.data;
    expect(setup.qr).toMatch(/^data:image\/png;base64,/);
    expect(setup.uri).toContain("otpauth://totp/");
    expect(setup.secret).toMatch(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/);

    expect((await post("/2fa/enable", { code: "000000" }, h)).status).toBe(400);
    expect((await api().get("/api/auth/2fa/status").set(h)).body.data.enabled).toBe(false);

    const ok = await post("/2fa/enable", { code: totpAt(setup.secret.replace(/\s/g, "")) }, h);
    expect(ok.status).toBe(200);
    expect(ok.body.data.backupCodes).toHaveLength(10);
    expect(ok.body.data.backupCodes[0]).toMatch(/^[a-z0-9]{5}-[a-z0-9]{5}$/);
    const st = (await api().get("/api/auth/2fa/status").set(h)).body.data;
    expect(st).toMatchObject({ enabled: true, backupCodesLeft: 10 });
    expect((await post("/2fa/setup", {}, h)).status).toBe(409);
  });

  it("never reveals the secret or backup hashes anywhere", async () => {
    await enrol(user, h);
    const me = JSON.stringify((await api().get("/api/auth/me").set(h)).body);
    expect(me).not.toMatch(/twoFactorSecret|twoFactorBackup|twoFactorPending|twoFactorLastStep/);
    expect((await api().get("/api/auth/me").set(h)).body.data.user.twoFactor).toEqual({ enabled: true, required: false });
    const stored = await User.findById(user._id).select("+twoFactorSecret +twoFactorBackup");
    expect(stored.twoFactorSecret.startsWith("v1:")).toBe(true); // encrypted at rest
    expect(stored.twoFactorBackup.every((x) => /^[0-9a-f]{64}$/.test(x))).toBe(true); // hashed, never the codes
  });

  it("refuses to enable without having scanned first", async () => {
    expect((await post("/2fa/enable", { code: "123456" }, h)).status).toBe(400);
  });
});

describe("signing in with it", () => {
  let user, secret, backup;
  beforeEach(async () => {
    user = await createUser(ROLES.TEACHER);
    const h = bearer((await loginAs(user)).token);
    ({ secret, backup } = await enrol(user, h));
  });

  it("holds the session back until the code is given", async () => {
    const first = await signIn(user);
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ twoFactorRequired: true, challengeToken: expect.any(String) });
    expect(first.headers["set-cookie"]).toBeUndefined(); // no session yet
    expect(first.body.data.accessToken).toBeUndefined();

    // A code that was already used to switch it on can't be reused straight away (replay), so wait a step.
    await User.updateOne({ _id: user._id }, { $unset: { twoFactorLastStep: 1 } });
    const done = await post("/2fa/verify", { challengeToken: first.body.data.challengeToken, code: totpAt(secret) });
    expect(done.status).toBe(200);
    expect(done.body.data.accessToken).toBeTruthy();
    expect(done.headers["set-cookie"].join()).toContain("refreshToken=");
    expect((await api().get("/api/auth/me").set(bearer(done.body.data.accessToken))).status).toBe(200);
  });

  it("refuses wrong codes, and the code can only be used once", async () => {
    await User.updateOne({ _id: user._id }, { $unset: { twoFactorLastStep: 1 } });
    const { challengeToken } = (await signIn(user)).body.data;
    expect((await post("/2fa/verify", { challengeToken, code: "000000" })).status).toBe(401);
    const code = totpAt(secret);
    expect((await post("/2fa/verify", { challengeToken, code })).status).toBe(200);
    const again = (await signIn(user)).body.data.challengeToken;
    expect((await post("/2fa/verify", { challengeToken: again, code })).status).toBe(401); // same 30-second code, replayed
  });

  it("accepts each backup code once", async () => {
    const { challengeToken } = (await signIn(user)).body.data;
    expect((await post("/2fa/verify", { challengeToken, code: backup[0] })).status).toBe(200);
    const next = (await signIn(user)).body.data.challengeToken;
    expect((await post("/2fa/verify", { challengeToken: next, code: backup[0] })).status).toBe(401);
    const left = (await post("/2fa/verify", { challengeToken: next, code: backup[1].toUpperCase().replace("-", "") })).body.data;
    expect(left.backupCodesLeft).toBe(8); // typed without the dash, in capitals: still fine
  });

  it("rejects a forged, expired or wrong-purpose challenge", async () => {
    const jwt = (await import("jsonwebtoken")).default;
    const wrongPurpose = jwt.sign({ sub: String(user._id) }, process.env.JWT_REFRESH_SECRET); // e.g. a refresh-style token
    const access = (await loginAs(user).catch(() => ({}))).token;
    const expired = jwt.sign({ sub: String(user._id), purpose: "2fa" }, process.env.JWT_REFRESH_SECRET, { expiresIn: -10 });
    for (const t of [wrongPurpose, expired, "junk", access ?? "x"]) expect((await post("/2fa/verify", { challengeToken: t, code: totpAt(secret) })).status).toBe(401);
  });

  it("locks the account after repeated wrong codes, like wrong passwords", async () => {
    const { challengeToken } = (await signIn(user)).body.data;
    for (let i = 0; i < 3; i++) expect((await post("/2fa/verify", { challengeToken, code: "000000" })).status).toBe(401);
    const locked = await post("/2fa/verify", { challengeToken, code: totpAt(secret) });
    expect(locked.status).toBe(423);
  });

  it("records sign-ins and failures in the audit trail", async () => {
    const { challengeToken } = (await signIn(user)).body.data;
    await post("/2fa/verify", { challengeToken, code: "000000" });
    await auditIdle();
    const actions = (await AuditLog.find({ actor: user._id, kind: "auth" }).sort({ createdAt: 1 })).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["auth.two_factor_enabled", "auth.login_password_ok", "auth.login_failed"]));
  });
});

describe("turning it off and renewing backup codes", () => {
  let user, h, secret;
  beforeEach(async () => {
    user = await createUser(ROLES.TEACHER); h = bearer((await loginAs(user)).token);
    ({ secret } = await enrol(user, h));
    await User.updateOne({ _id: user._id }, { $unset: { twoFactorLastStep: 1 } });
  });

  it("needs the password and a current code", async () => {
    expect((await post("/2fa/disable", { password: "wrong-password", code: totpAt(secret) }, h)).status).toBe(400);
    expect((await post("/2fa/disable", { password: PASSWORD, code: "000000" }, h)).status).toBe(400);
    expect((await post("/2fa/disable", { password: PASSWORD, code: totpAt(secret) }, h)).status).toBe(200);
    expect((await signIn(user)).body.data.accessToken).toBeTruthy(); // signs straight in again
  });

  it("replaces backup codes, and the old ones stop working", async () => {
    const before = (await User.findById(user._id).select("+twoFactorBackup")).twoFactorBackup;
    const renewed = await post("/2fa/backup-codes", { code: totpAt(secret) }, h);
    expect(renewed.body.data.backupCodes).toHaveLength(10);
    const after = (await User.findById(user._id).select("+twoFactorBackup")).twoFactorBackup;
    expect(after.some((x) => before.includes(x))).toBe(false);
  });
});

describe("when it is required", () => {
  beforeEach(() => { process.env.TWO_FACTOR_ENFORCEMENT = "required"; });
  afterEach(() => { process.env.TWO_FACTOR_ENFORCEMENT = "optional"; });

  it("lets admins, finance and HR use only the security screens until they have set it up", async () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.HR_MANAGER]) {
      const u = await createUser(role);
      const login = await loginAs(u);
      const h = bearer(login.token);
      expect(login.res.body.data.user.twoFactor).toEqual({ enabled: false, required: true });
      const blocked = await api().get("/api/dashboard").set(h);
      expect(blocked.status).toBe(403);
      expect(blocked.body.details).toEqual({ code: "TWO_FACTOR_SETUP_REQUIRED" });
      expect((await api().get("/api/auth/me").set(h)).status).toBe(200);
      const { enabled } = await enrol(u, h);
      expect(enabled.status).toBe(200);
      expect((await api().get("/api/dashboard").set(h)).status).toBe(200); // unlocked
    }
  });

  it("doesn't ask teachers or parents", async () => {
    for (const role of [ROLES.TEACHER, ROLES.PARENT, ROLES.PRINCIPAL]) {
      const u = await createUser(role); const h = bearer((await loginAs(u)).token);
      expect((await api().get("/api/auth/me").set(h)).body.data.user.twoFactor.required).toBe(false);
    }
  });

  it("won't let a required role turn it off", async () => {
    const u = await createUser(ROLES.ACCOUNTANT); const h = bearer((await loginAs(u)).token);
    const { secret } = await enrol(u, h);
    await User.updateOne({ _id: u._id }, { $unset: { twoFactorLastStep: 1 } });
    expect((await post("/2fa/disable", { password: PASSWORD, code: totpAt(secret) }, h)).status).toBe(403);
  });
});

describe("resetting for someone who lost their phone", () => {
  it("lets another administrator clear it and sign the person out everywhere", async () => {
    const admin = await createUser(ROLES.ADMIN), victim = await createUser(ROLES.TEACHER);
    const ah = bearer((await loginAs(admin)).token), vh = bearer((await loginAs(victim)).token);
    await enrol(victim, vh);
    expect((await post(`/2fa/reset/${victim._id}`, {}, bearer((await loginAs(await createUser(ROLES.TEACHER))).token))).status).toBe(403);
    expect((await post(`/2fa/reset/${admin._id}`, {}, ah)).status).toBe(400); // not for yourself
    const res = await post(`/2fa/reset/${victim._id}`, {}, ah);
    expect(res.status).toBe(200);
    const u = await User.findById(victim._id).select("+refreshTokens +twoFactorSecret");
    expect([u.twoFactorEnabled, u.twoFactorSecret, u.refreshTokens.length]).toEqual([false, undefined, 0]);
    expect((await signIn(victim)).body.data.accessToken).toBeTruthy();
    expect((await post("/2fa/reset/nope", {}, ah)).status).toBe(404);
  });
});
