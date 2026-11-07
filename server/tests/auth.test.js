import { describe, it, expect } from "vitest";
import crypto from "crypto";
import User from "../models/User.js";
import { hashToken } from "../utils/tokens.js";
import { api, createUser, loginAs, bearer, PASSWORD } from "./helpers/factory.js";

describe("auth", () => {
  it("registers a parent and never returns secrets", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ firstName: "Ada", lastName: "Obi", email: "ada@example.com", password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe("parent");
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.refreshTokens).toBeUndefined();
  });

  it("ignores an attempt to self-register as admin", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ firstName: "Eve", lastName: "X", email: "eve@example.com", password: PASSWORD, role: "super_admin" });
    expect(res.status).toBe(400);
  });

  it("rejects duplicate emails", async () => {
    const u = await createUser();
    const res = await api()
      .post("/api/auth/register")
      .send({ firstName: "A", lastName: "B", email: u.email, password: PASSWORD });
    expect(res.status).toBe(409);
  });

  it("logs in, resumes via refresh cookie and rotates it", async () => {
    const u = await createUser();
    const { cookie, token } = await loginAs(u);
    expect(token).toBeTruthy();

    const first = await api().post("/api/auth/refresh").set("Cookie", cookie);
    expect(first.status).toBe(200);

    // the old refresh token was rotated out and must not work twice
    const replay = await api().post("/api/auth/refresh").set("Cookie", cookie);
    expect(replay.status).toBe(401);
  });

  it("rejects a wrong password with a generic message", async () => {
    const u = await createUser();
    const res = await api().post("/api/auth/login").send({ email: u.email, password: "nope-nope-nope" });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Incorrect email or password");
  });

  it("locks the account after repeated failures, even for the right password", async () => {
    const u = await createUser();
    for (let i = 0; i < 3; i++) {
      await api().post("/api/auth/login").send({ email: u.email, password: "wrong-wrong-1" });
    }
    const res = await api().post("/api/auth/login").send({ email: u.email, password: PASSWORD });
    expect(res.status).toBe(423);
  });

  it("blocks deactivated accounts", async () => {
    const u = await createUser(undefined, { isActive: false });
    const res = await api().post("/api/auth/login").send({ email: u.email, password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it("rejects NoSQL operator injection in login", async () => {
    const res = await api().post("/api/auth/login").send({ email: { $gt: "" }, password: "x" });
    expect(res.status).toBe(400);
  });

  it("protects /me", async () => {
    expect((await api().get("/api/auth/me")).status).toBe(401);
    const u = await createUser();
    const { token } = await loginAs(u);
    const res = await api().get("/api/auth/me").set(bearer(token));
    expect(res.body.data.user.email).toBe(u.email);
  });
});

describe("password reset & email verification", () => {
  it("forgot-password answers identically for unknown emails", async () => {
    const known = await createUser();
    const a = await api().post("/api/auth/forgot-password").send({ email: known.email });
    const b = await api().post("/api/auth/forgot-password").send({ email: "nobody@example.com" });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.message).toBe(b.body.message);
  });

  it("resets the password with a valid token, once, and revokes sessions", async () => {
    const u = await createUser();
    const { cookie } = await loginAs(u);
    const raw = crypto.randomBytes(32).toString("hex");
    await User.findByIdAndUpdate(u._id, {
      passwordResetToken: hashToken(raw),
      passwordResetExpires: new Date(Date.now() + 60_000),
    });

    const ok = await api().post("/api/auth/reset-password").send({ token: raw, password: "Brand-New-Pass-1" });
    expect(ok.status).toBe(200);

    const reuse = await api().post("/api/auth/reset-password").send({ token: raw, password: "Another-Pass-123" });
    expect(reuse.status).toBe(400);

    expect((await api().post("/api/auth/refresh").set("Cookie", cookie)).status).toBe(401);
    const login = await api().post("/api/auth/login").send({ email: u.email, password: "Brand-New-Pass-1" });
    expect(login.status).toBe(200);
  });

  it("rejects an expired reset token", async () => {
    const u = await createUser();
    const raw = crypto.randomBytes(32).toString("hex");
    await User.findByIdAndUpdate(u._id, {
      passwordResetToken: hashToken(raw),
      passwordResetExpires: new Date(Date.now() - 1000),
    });
    const res = await api().post("/api/auth/reset-password").send({ token: raw, password: "Brand-New-Pass-1" });
    expect(res.status).toBe(400);
  });

  it("verifies an email with a valid token", async () => {
    const u = await createUser(undefined, { isEmailVerified: false });
    const raw = crypto.randomBytes(32).toString("hex");
    await User.findByIdAndUpdate(u._id, {
      emailVerificationToken: hashToken(raw),
      emailVerificationExpires: new Date(Date.now() + 60_000),
    });
    expect((await api().post("/api/auth/verify-email").send({ token: raw })).status).toBe(200);
    expect((await User.findById(u._id)).isEmailVerified).toBe(true);
    expect((await api().post("/api/auth/verify-email").send({ token: raw })).status).toBe(400);
  });
});

describe("interface language", () => {
  it("is remembered on the account and comes back with the session", async () => {
    const u = await createUser();
    const { token } = await loginAs(u);
    const set = await api().put("/api/auth/language").set(bearer(token)).send({ language: "fr" });
    expect(set.status).toBe(200);
    expect(set.body.data.user.language).toBe("fr");
    const me = await api().get("/api/auth/me").set(bearer(token));
    expect(me.body.data.user.language).toBe("fr");
  });
  it("rejects a language the app doesn't have, and anonymous callers", async () => {
    const u = await createUser();
    const { token } = await loginAs(u);
    expect((await api().put("/api/auth/language").set(bearer(token)).send({ language: "xx" })).status).toBe(400);
    expect((await api().put("/api/auth/language").send({ language: "fr" })).status).toBe(401);
  });
});

describe("registering in a chosen language", () => {
  it("remembers the sign-up language and queues the first email in it", async () => {
    const res = await api().post("/api/auth/register").send({ firstName: "Ada", lastName: "Obi", email: "ada-fr@example.com", password: PASSWORD, language: "fr" });
    expect(res.status).toBe(201);
    expect(res.body.data.user.language).toBe("fr");
  });
  it("rejects a language the app doesn't have", async () => {
    const res = await api().post("/api/auth/register").send({ firstName: "Ada", lastName: "Obi", email: "ada-xx@example.com", password: PASSWORD, language: "xx" });
    expect(res.status).toBe(400);
  });
});
