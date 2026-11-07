import { describe, it, expect } from "vitest";
import { listRoutes, fill } from "./helpers/routes.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const routes = listRoutes().filter((r) => r.path.startsWith("/api/"));

// The only API routes that may be used without signing in, each with the reason.
const PUBLIC = new Set([
  "GET /api/health", "GET /api/health/ready", // load balancers and uptime monitors
  "POST /api/auth/register", "POST /api/auth/login", "POST /api/auth/refresh", "POST /api/auth/logout",
  "POST /api/auth/forgot-password", "POST /api/auth/reset-password", "POST /api/auth/verify-email",
  "GET /api/verify/:code", // checks a printed report card against its code: shows only the school, term, initials and whether it is intact
  "GET /api/settings/region", // how the school writes dates, money and phone numbers: no personal data, needed before sign-in
  "POST /api/auth/2fa/verify", // second step of signing in: proves itself with a short-lived challenge token plus the code
  "POST /api/webhooks/paystack", // authenticated by its HMAC signature instead
  "GET /api/webhooks/whatsapp", "POST /api/webhooks/whatsapp", // Meta: a shared verify token, and an HMAC signature on every call
]);
const isPublic = (r) => PUBLIC.has(`${r.method} ${r.path}`) || (r.method === "GET" && /^\/api\/calendar\/feed\//.test(r.path)); // personal calendar link carries its own secret token

describe("route inventory", () => {
  it("finds the API's routes (guards against this test silently checking nothing)", () => {
    expect(routes.length).toBeGreaterThan(250);
    expect(routes.some((r) => r.method === "POST" && r.path === "/api/boarding/exeats")).toBe(true);
    expect(routes.some((r) => r.method === "GET" && r.path === "/api/privacy/export/:userId")).toBe(true);
  });
});

describe("every private route refuses anonymous callers", () => {
  const priv = routes.filter((r) => !isPublic(r));
  it.each(priv.map((r) => [`${r.method} ${r.path}`, r]))("%s", async (_, r) => {
    const res = await api()[r.method.toLowerCase()](fill(r.path)).send({});
    expect(res.status, `${r.method} ${r.path} answered ${res.status} without a token`).toBe(401);
  });
});

describe("a forged or tampered token is refused everywhere", () => {
  it("rejects an unsigned (alg=none) token and a token signed with the wrong secret", async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "000000000000000000000000", role: "super_admin" })}.`;
    const jwt = (await import("jsonwebtoken")).default;
    const wrong = jwt.sign({ sub: "000000000000000000000000", role: "super_admin" }, "not-the-real-secret-0123456789abcdef");
    for (const token of [none, wrong]) expect((await api().get("/api/students").set(bearer(token))).status).toBe(401);
  });

  it("ignores the role claim inside a token: permissions come from the database", async () => {
    const user = await createUser(ROLES.PARENT);
    const jwt = (await import("jsonwebtoken")).default;
    const token = jwt.sign({ sub: String(user._id), role: "super_admin" }, process.env.JWT_ACCESS_SECRET, { expiresIn: "5m" });
    expect((await api().get("/api/audit").set(bearer(token))).status).toBe(403);
  });

  it("stops working the moment an account is deactivated", async () => {
    const user = await createUser(ROLES.TEACHER);
    const { token } = await loginAs(user);
    expect((await api().get("/api/auth/me").set(bearer(token))).status).toBe(200);
    user.isActive = false; await user.save();
    expect((await api().get("/api/auth/me").set(bearer(token))).status).toBe(401);
  });
});

describe("no route falls over on junk input", () => {
  // Signed in as the most powerful role, every route is hit with an unknown id and an empty body.
  // A well-behaved API answers with a client error (4xx) or success, never a server crash (5xx).
  const SKIP = new Set(["POST /api/auth/logout"]);
  const runnable = routes.filter((r) => !isPublic(r) && !SKIP.has(`${r.method} ${r.path}`) && !/export|\.csv|\/pdf|manifest|payslip$|receipt|statement/.test(r.path));
  it("answers every route with something other than a 5xx", async () => {
    const admin = await createUser(ROLES.SUPER_ADMIN);
    const h = bearer((await loginAs(admin)).token);
    const crashed = [];
    for (const r of runnable) {
      const res = await api()[r.method.toLowerCase()](fill(r.path)).set(h).send({});
      if (res.status >= 500) crashed.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    expect(crashed).toEqual([]);
  }, 240_000);
});

describe("stolen refresh tokens", () => {
  const refresh = (cookie) => api().post("/api/auth/refresh").set("Cookie", cookie);

  it("treats an old token shown again after the grace period as theft and ends every session", async () => {
    const user = await createUser(ROLES.PARENT);
    const User = (await import("../models/User.js")).default;
    const login = await loginAs(user);
    const stolen = login.cookie[0].split(";")[0];
    const rotated = await refresh(stolen); // the owner refreshes normally
    expect(rotated.status).toBe(200);
    const owner = rotated.headers["set-cookie"][0].split(";")[0];

    // Within seconds: a second tab racing is harmless, and the owner stays signed in.
    expect((await refresh(stolen)).status).toBe(401);
    expect((await refresh(owner)).status).toBe(200);

    // Long after: the same old token appearing again means somebody copied it.
    await User.collection.updateOne({ _id: user._id }, { $set: { "rotatedTokens.$[].at": new Date(Date.now() - 5 * 60_000) } });
    const thief = await refresh(stolen);
    expect(thief.status).toBe(401);
    const current = (await User.findById(user._id).select("+refreshTokens")).refreshTokens;
    expect(current).toHaveLength(0);
  });

  it("never exposes the token history to the client", async () => {
    const user = await createUser(ROLES.PARENT);
    const res = await loginAs(user);
    expect(JSON.stringify(res.res.body)).not.toMatch(/rotatedTokens|refreshTokens/);
  });
});

describe("health checks", () => {
  it("reports liveness and readiness without needing a login", async () => {
    expect((await api().get("/api/health")).status).toBe(200);
    const ready = await api().get("/api/health/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.message).toBe("Ready");
  });
});

describe("tokens", () => {
  it("are pinned to one signing algorithm", async () => {
    const jwt = (await import("jsonwebtoken")).default;
    const user = await createUser(ROLES.PARENT);
    const hs512 = jwt.sign({ sub: String(user._id) }, process.env.JWT_ACCESS_SECRET, { algorithm: "HS512" });
    expect((await api().get("/api/auth/me").set(bearer(hs512))).status).toBe(401);
  });
});

describe("rate limiting", () => {
  it("counts signed-in people one by one, and everyone else by address", async () => {
    const { rateIdentity } = await import("../utils/rateIdentity.js");
    const a = await createUser(ROLES.TEACHER), b = await createUser(ROLES.TEACHER);
    const ta = (await loginAs(a)).token, tb = (await loginAs(b)).token;
    const req = (h, ip = "41.58.1.1") => ({ headers: Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])), ip }); // Express lower-cases header names
    // Two staff behind the same school router are separate.
    expect(rateIdentity(req(bearer(ta))).key).toBe(`u:${a._id}`);
    expect(rateIdentity(req(bearer(tb))).key).toBe(`u:${b._id}`);
    expect(rateIdentity(req(bearer(ta))).signedIn).toBe(true);
    // A forged or missing token earns no extra allowance: counted by address, anonymously.
    expect(rateIdentity(req(bearer("forged.token.here")))).toEqual({ key: "ip:41.58.1.1", signedIn: false });
    expect(rateIdentity(req({}))).toEqual({ key: "ip:41.58.1.1", signedIn: false });
  });
});
