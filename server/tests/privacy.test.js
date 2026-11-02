import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import Invoice from "../models/Invoice.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import StudentDocument from "../models/StudentDocument.js";
import User from "../models/User.js";
import ErasureRequest from "../models/ErasureRequest.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";
import mongoose from "mongoose";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const get = (u, p) => api().get(`/api/privacy${p}`).set(u.h);
const post = (u, p, b = {}) => api().post(`/api/privacy${p}`).set(u.h).send(b);
const ask = (u, subject, reason = "Please remove my data") => post(u, "/requests", { subjectId: String(subject._id), reason });
const oid = () => new mongoose.Types.ObjectId();

beforeEach(async () => {
  ctx = { admin: await as(ROLES.ADMIN), admin2: await as(ROLES.ADMIN), principal: await as(ROLES.PRINCIPAL), mum: await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", phone: "08035550101" }), other: await as(ROLES.PARENT), teacher: await as(ROLES.TEACHER, { firstName: "Tola", lastName: "Teacher" }) };
  ctx.kidUser = await createUser(ROLES.STUDENT, { firstName: "Ada", lastName: "Eze", email: "ada@students.school.local" });
  ctx.ada = await Student.create({ user: ctx.kidUser._id, studentId: "STU-1", dateOfBirth: new Date("2013-05-17"), gender: "female", nationality: "Nigerian", allergies: "Peanuts", emergencyContactName: "Aunty Bisi", emergencyContactPhone: "08030000000", health: { conditions: "Asthma" }, authorisedPickup: [{ name: "Aunty Bisi" }], yearGroup: "Year 7", guardians: [{ parent: ctx.mum.user._id }] });
  await Staff.create({ user: ctx.teacher.user._id, staffId: "STF-1", status: "inactive", payroll: { accountNumber: "0123456789", bankName: "GTB" } });
});

describe("exporting data", () => {
  it("gives a person a copy of their own data, without secrets", async () => {
    const res = await get(ctx.mum, "/export/me");
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("attachment");
    const data = JSON.parse(res.text);
    expect(data.account.email).toBe(ctx.mum.user.email);
    expect(data.children).toEqual([{ name: "Ada Eze", studentId: "STU-1", relationship: "Parent" }]);
    expect(res.text).not.toMatch(/refreshTokens|"password"|passwordResetToken/);
  });

  it("lets a guardian export their child's data, and nobody else's", async () => {
    const mine = await get(ctx.mum, `/export/${ctx.kidUser._id}`);
    expect(mine.status).toBe(200);
    expect(JSON.parse(mine.text).studentRecord.allergies).toBe("Peanuts");
    expect((await get(ctx.other, `/export/${ctx.kidUser._id}`)).status).toBe(403);
    expect((await get(ctx.teacher, `/export/${ctx.mum.user._id}`)).status).toBe(403);
    expect((await get(ctx.admin, `/export/${ctx.kidUser._id}`)).status).toBe(200);
    expect((await api().get("/api/privacy/export/me")).status).toBe(401);
  });

  it("includes staff pay details for the staff member themselves", async () => {
    const data = JSON.parse((await get(ctx.teacher, "/export/me")).text);
    expect(data.staffRecord.payroll.accountNumber).toBe("0123456789");
  });

  it("is recorded in the audit trail", async () => {
    await get(ctx.mum, "/export/me");
    const { auditIdle } = await import("../services/audit.js");
    await auditIdle();
    const AuditLog = (await import("../models/AuditLog.js")).default;
    expect(await AuditLog.countDocuments({ kind: "access", actor: ctx.mum.user._id })).toBe(1);
  });
});

describe("asking for erasure", () => {
  it("lets people ask for themselves or their own child, not anyone else", async () => {
    expect((await ask(ctx.teacher, ctx.teacher.user)).status).toBe(201);
    expect((await ask(ctx.mum, ctx.kidUser)).status).toBe(201);
    expect((await ask(ctx.other, ctx.mum.user)).status).toBe(403);
    expect((await post(ctx.mum, "/requests", { subjectId: "nope" })).status).toBe(400);
    expect((await post(ctx.mum, "/requests", { subjectId: String(oid()) })).status).toBe(404);
  });

  it("allows only one open request per person, and the admins are told", async () => {
    await ask(ctx.mum, ctx.kidUser);
    expect((await ask(ctx.mum, ctx.kidUser)).status).toBe(409);
    expect(await Notification.countDocuments({ user: ctx.admin.user._id, category: "privacy" })).toBe(1);
  });

  it("shows admins everything and everyone else only their own requests", async () => {
    await ask(ctx.mum, ctx.mum.user); await ask(ctx.teacher, ctx.teacher.user);
    expect((await get(ctx.admin, "/requests")).body.data.requests).toHaveLength(2);
    const mine = (await get(ctx.mum, "/requests")).body.data;
    expect(mine.requests).toHaveLength(1);
    expect(mine.admin).toBe(false);
  });

  it("lets the requester withdraw an open request", async () => {
    const id = (await ask(ctx.mum, ctx.mum.user)).body.data.request.id;
    expect((await post(ctx.other, `/requests/${id}/cancel`)).status).toBe(404);
    expect((await post(ctx.mum, `/requests/${id}/cancel`)).body.data.request.status).toBe("cancelled");
    expect((await ask(ctx.mum, ctx.mum.user)).status).toBe(201);
  });
});

describe("deciding", () => {
  it("only administrators decide", async () => {
    const id = (await ask(ctx.teacher, ctx.teacher.user)).body.data.request.id;
    expect((await post(ctx.principal, `/requests/${id}/decision`, { decision: "approve" })).status).toBe(403);
    expect((await post(ctx.teacher, `/requests/${id}/decision`, { decision: "approve" })).status).toBe(403);
  });

  it("a decline needs a reason and tells the requester", async () => {
    const id = (await ask(ctx.mum, ctx.mum.user)).body.data.request.id;
    expect((await post(ctx.admin, `/requests/${id}/decision`, { decision: "decline" })).status).toBe(400);
    const res = await post(ctx.admin, `/requests/${id}/decision`, { decision: "decline", note: "We're legally required to keep this for now" });
    expect(res.body.data.request.status).toBe("declined");
    expect(await Notification.countDocuments({ user: ctx.mum.user._id, category: "privacy" })).toBe(1);
    expect((await post(ctx.admin, `/requests/${id}/decision`, { decision: "approve" })).status).toBe(409);
  });

  it("erases a former member of staff: identity and bank details go, access ends", async () => {
    await Message.create({ conversation: oid(), sender: ctx.teacher.user._id, body: "Ada's mum called about her asthma" });
    await Notification.create({ user: ctx.teacher.user._id, category: "leave", title: "x" });
    const id = (await ask(ctx.teacher, ctx.teacher.user)).body.data.request.id;
    expect((await post(ctx.teacher, `/requests/${id}/decision`, { decision: "approve" })).status).toBe(403);
    const res = await post(ctx.admin, `/requests/${id}/decision`, { decision: "approve" });
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe("completed");
    expect(res.body.data.request.outcome.kept.length).toBeGreaterThan(0);

    const u = await User.findById(ctx.teacher.user._id);
    expect(u).toMatchObject({ firstName: "Former", lastName: "User", isActive: false });
    expect(u.email).toMatch(/@erased\.invalid$/);
    expect(u.phone).toBeUndefined();
    expect(u.erasedAt).toBeTruthy();
    expect((await Staff.findOne({ user: u._id })).payroll?.accountNumber).toBeUndefined();
    expect((await Message.findOne({ sender: u._id })).body).toBe("[Message removed]");
    expect(await Notification.countDocuments({ user: u._id })).toBe(0);
    expect((await api().post("/api/auth/login").send({ email: ctx.teacher.user.email, password: "Str0ng-Pass-123" })).status).toBe(401);
    expect((await api().get("/api/auth/me").set(ctx.teacher.h)).status).toBe(401);
    expect((await get(ctx.admin, `/export/${u._id}`)).status).toBe(409);
    expect((await ask(ctx.admin, u)).status).toBe(409);
  });

  it("erases a withdrawn student but keeps the school's records, minus the identifying details", async () => {
    await Student.updateOne({ _id: ctx.ada._id }, { status: "withdrawn" });
    await StudentDocument.create({ student: ctx.ada._id, title: "Birth cert", fileName: "b.pdf", fileKey: "nope/b.pdf", uploadedBy: ctx.admin.user._id });
    const id = (await ask(ctx.mum, ctx.kidUser)).body.data.request.id;
    const res = await post(ctx.admin, `/requests/${id}/decision`, { decision: "approve" });
    expect(res.status).toBe(200);
    const s = await Student.findById(ctx.ada._id);
    expect(s.studentId).toBe("STU-1");
    expect(s.dateOfBirth.toISOString().slice(0, 10)).toBe("2013-01-01");
    expect([s.nationality, s.allergies, s.emergencyContactName]).toEqual([undefined, undefined, undefined]);
    expect(s.health.conditions).toBeUndefined();
    expect(s.authorisedPickup).toHaveLength(0);
    expect(await StudentDocument.countDocuments({ student: ctx.ada._id })).toBe(0);
    expect((await User.findById(ctx.kidUser._id)).firstName).toBe("Former");
  });
});

describe("what blocks an erasure", () => {
  const blockerOf = async (subject, by = ctx.admin) => {
    const id = (await ask(by, subject)).body.data.request.id;
    const res = await post(ctx.admin2, `/requests/${id}/decision`, { decision: "approve" });
    return { res, id };
  };

  it("won't erase an enrolled student", async () => {
    const { res } = await blockerOf(ctx.kidUser);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/enrolled student/);
    expect((await User.findById(ctx.kidUser._id)).firstName).toBe("Ada");
    expect((await ErasureRequest.findOne()).status).toBe("pending");
  });

  it("won't erase current staff, a guardian of an enrolled child, or someone with unpaid fees or a book out", async () => {
    await Staff.updateOne({ user: ctx.teacher.user._id }, { status: "active" });
    expect((await blockerOf(ctx.teacher.user)).res.body.message).toMatch(/current staff/);
    expect((await blockerOf(ctx.mum.user)).res.body.message).toMatch(/still enrolled/);

    await Student.updateOne({ _id: ctx.ada._id }, { status: "graduated" });
    await Invoice.create({ invoiceNumber: "INV-1", student: ctx.ada._id, academicYearId: oid(), academicYearLabel: "2026/2027", termId: oid(), termLabel: "T1", items: [{ name: "Tuition", amount: 1000 }], totalAmount: 1000, status: "unpaid", dueDate: new Date() });
    await ErasureRequest.deleteMany({});
    expect((await blockerOf(ctx.mum.user)).res.body.message).toMatch(/unpaid school fees/);
  });

  it("shows admins the blockers beside each open request", async () => {
    await ask(ctx.mum, ctx.kidUser);
    const item = (await get(ctx.admin, "/requests")).body.data.requests[0];
    expect(item.blockers[0]).toMatch(/enrolled student/);
  });

  it("won't let an administrator approve their own erasure, but another one can", async () => {
    const id = (await ask(ctx.admin, ctx.admin.user)).body.data.request.id;
    const self = await post(ctx.admin, `/requests/${id}/decision`, { decision: "approve" });
    expect(self.status).toBe(409);
    expect(self.body.message).toMatch(/Another administrator/);

    // Another administrator can approve it.
    expect((await post(ctx.admin2, `/requests/${id}/decision`, { decision: "approve" })).status).toBe(200);
  });
});

describe("finding people", () => {
  it("lets admins search, nobody else", async () => {
    const res = await get(ctx.admin, "/people?q=eze");
    expect(res.body.data.people.map((p) => p.name)).toEqual(expect.arrayContaining(["Ngozi Eze", "Ada Eze"]));
    expect((await get(ctx.mum, "/people?q=eze")).status).toBe(403);
    expect((await get(ctx.admin, "/people?q=e")).body.data.people).toEqual([]);
  });

  it("tells each person whose data they can manage", async () => {
    const mine = (await get(ctx.mum, "/options")).body.data;
    expect(mine.children).toEqual([{ id: String(ctx.kidUser._id), name: "Ada Eze", studentId: "STU-1" }]);
    expect(mine.admin).toBe(false);
    expect((await get(ctx.admin, "/options")).body.data.admin).toBe(true);
  });
});
