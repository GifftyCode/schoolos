import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import { auditIdle } from "../services/audit.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer, PASSWORD } from "./helpers/factory.js";

let admin, principal, teacher;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const trail = async (f = {}) => { await auditIdle(); return AuditLog.find(f).sort({ createdAt: 1 }); };

beforeEach(async () => {
  admin = await as(ROLES.ADMIN, { firstName: "Ada", lastName: "Admin" });
  principal = await as(ROLES.PRINCIPAL);
  teacher = await as(ROLES.TEACHER);
});

describe("recording", () => {
  it("records sign-ins with who and from where", async () => {
    const rows = await trail({ action: "auth.login" });
    expect(rows).toHaveLength(3);
    expect(rows[0].kind).toBe("auth");
    expect(rows[0].actorName).toBe("Ada Admin");
    expect(rows[0].outcome).toBe("ok");
  });

  it("records failed sign-ins with the email tried, but never the password", async () => {
    await api().post("/api/auth/login").send({ email: "nobody@example.com", password: "Wrong-Pass-999" });
    const [row] = await trail({ action: "auth.login_failed" });
    expect(row.outcome).toBe("denied");
    expect(row.detail).toContain("nobody@example.com");
    expect(JSON.stringify(row)).not.toContain("Wrong-Pass-999");
  });

  it("records a change with the route and record id, and no request body", async () => {
    const res = await api().post("/api/boarding/houses").set(admin.h).send({ name: "Secret Hall", gender: "girls" });
    expect(res.status).toBe(201);
    const [row] = await trail({ action: "POST /api/boarding/houses" });
    expect(row.kind).toBe("change");
    expect(row.category).toBe("boarding");
    expect(row.outcome).toBe("ok");
    expect(row.actorRole).toBe(ROLES.ADMIN);
    expect(JSON.stringify(row)).not.toContain("Secret Hall");
  });

  it("swaps record ids for :id so the same action groups together", async () => {
    const id = new mongoose.Types.ObjectId().toString();
    await api().patch(`/api/boarding/houses/${id}`).set(admin.h).send({ name: "X" });
    const [row] = await trail({ action: "PATCH /api/boarding/houses/:id" });
    expect(row.targetId).toBe(id);
  });

  it("records refused attempts as denied", async () => {
    const res = await api().post("/api/boarding/houses").set(teacher.h).send({ name: "Nope", gender: "girls" });
    expect(res.status).toBe(403);
    const [row] = await trail({ outcome: "denied", category: "boarding" });
    expect(row.actorRole).toBe(ROLES.TEACHER);
  });

  it("doesn't record ordinary reads or noise", async () => {
    await api().get("/api/auth/me").set(admin.h);
    await api().get("/api/notifications").set(admin.h);
    await api().get("/api/health");
    const rows = await trail({ kind: { $ne: "auth" } });
    expect(rows).toHaveLength(0);
  });

  it("records downloads of exports", async () => {
    await api().get("/api/audit/export.csv").set(admin.h);
    const [row] = await trail({ kind: "access" });
    expect(row.action).toBe("GET /api/audit/export.csv");
  });

  it("records password changes and sign-outs", async () => {
    const login = await loginAs(teacher.user);
    await api().post("/api/auth/logout").set("Cookie", login.cookie);
    expect(await trail({ action: "auth.logout" })).toHaveLength(1);
    await api().post("/api/auth/change-password").set(teacher.h).send({ currentPassword: PASSWORD, newPassword: "An0ther-Pass-456" });
    expect(await trail({ action: "auth.password_changed" })).toHaveLength(1);
  });
});

describe("the trail can't be altered", () => {
  it("refuses edits and deletes through the model", async () => {
    await auditIdle();
    const row = await AuditLog.findOne();
    await expect(AuditLog.updateOne({ _id: row._id }, { actorName: "Someone else" })).rejects.toThrow(/can't be changed/);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/can't be changed/);
    row.actorName = "Edited";
    await expect(row.save()).rejects.toThrow(/can't be changed/);
    expect(await AuditLog.countDocuments()).toBeGreaterThan(0);
  });
});

describe("reading the trail", () => {
  beforeEach(async () => {
    await api().post("/api/boarding/houses").set(admin.h).send({ name: "Queen's", gender: "girls" });
    await api().post("/api/boarding/houses").set(teacher.h).send({ name: "Nope", gender: "girls" });
    await auditIdle();
  });

  it("lets leaders read it and nobody else", async () => {
    expect((await api().get("/api/audit").set(admin.h)).status).toBe(200);
    expect((await api().get("/api/audit").set(principal.h)).status).toBe(200);
    expect((await api().get("/api/audit").set(teacher.h)).status).toBe(403);
  });

  it("filters by outcome, area, person and words", async () => {
    const denied = await api().get("/api/audit?outcome=denied").set(admin.h);
    expect(denied.body.data.items.every((i) => i.outcome === "denied")).toBe(true);
    expect(denied.body.data.items.length).toBeGreaterThan(0);

    const area = await api().get("/api/audit?category=boarding&kind=change").set(admin.h);
    expect(area.body.data.items).toHaveLength(2);
    expect(area.body.data.categories).toContain("boarding");

    const mine = await api().get(`/api/audit?actor=${admin.user._id}`).set(admin.h);
    expect(mine.body.data.items.every((i) => i.actorId === String(admin.user._id))).toBe(true);

    const words = await api().get("/api/audit?q=ada%20admin").set(admin.h);
    expect(words.body.data.items.length).toBeGreaterThan(0);
  });

  it("filters by date and pages the results", async () => {
    const past = await api().get("/api/audit?to=2000-01-01").set(admin.h);
    expect(past.body.data.items).toHaveLength(0);
    const today = new Date().toISOString().slice(0, 10);
    const day = await api().get(`/api/audit?from=${today}&to=${today}&limit=2`).set(admin.h);
    expect(day.body.data.items).toHaveLength(2);
    expect(day.body.data.pagination.total).toBeGreaterThan(2);
  });

  it("exports CSV for admins only, guarding against formulas", async () => {
    await api().post("/api/auth/login").send({ email: "=HYPERLINK(1)", password: "x" });
    await auditIdle();
    const res = await api().get("/api/audit/export.csv").set(admin.h);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("When,Who,Role");
    expect(res.text).not.toMatch(/,=HYPERLINK/);
    expect((await api().get("/api/audit/export.csv").set(principal.h)).status).toBe(403);
  });

  it("shows a person their own recent sign-ins", async () => {
    const res = await api().get("/api/audit/mine").set(teacher.h);
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.data.items.every((i) => i.actorId === String(teacher.user._id) && i.kind === "auth")).toBe(true);
  });
});
