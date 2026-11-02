import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import Student from "../models/Student.js";
import ClinicVisit from "../models/ClinicVisit.js";
import ClinicStockItem from "../models/ClinicStockItem.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { runClinicReminders } from "../services/clinic.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const days = (n) => new Date(schoolToday().getTime() + n * DAY);
const ymd = (n) => days(n).toISOString().slice(0, 10);
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const post = (u, path, body = {}) => api().post(`/api/clinic${path}`).set(u.h).send(body);
const patch = (u, path, body = {}) => api().patch(`/api/clinic${path}`).set(u.h).send(body);
const get = (u, path) => api().get(`/api/clinic${path}`).set(u.h);
const note = (u) => Notification.find({ user: u.user._id, category: "health" }).sort({ createdAt: 1 });
const visit = (over = {}, u = ctx.nurse) => post(u, "/visits", { studentId: String(ctx.ada.doc._id), complaint: "Headache", outcome: "returned_to_class", ...over });

beforeEach(async () => {
  ctx = {
    nurse: await as(ROLES.NURSE, { firstName: "Nkechi", lastName: "Nurse" }),
    nurse2: await as(ROLES.NURSE, { firstName: "Other", lastName: "Nurse" }),
    admin: await as(ROLES.ADMIN),
    teacher: await as(ROLES.TEACHER),
    principal: await as(ROLES.PRINCIPAL),
    mum: await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", phone: "08031234567" }),
    other: await as(ROLES.PARENT),
  };
  const kid = async (n, first, parent, extra = {}) => {
    const w = await as(ROLES.STUDENT, { firstName: first, lastName: "Eze", email: `k${n}@students.school.local` });
    w.doc = await Student.create({ user: w.user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: parent.user._id, relationship: "Mother" }], ...extra });
    return w;
  };
  ctx.ada = await kid(1, "Ada", ctx.mum, { allergies: "Peanuts (severe)", health: { bloodGroup: "O+", genotype: "AS", conditions: "Asthma", medications: "Ventolin inhaler" }, emergencyContactName: "Uncle Tunde", emergencyContactPhone: "0809 999 8888", authorisedPickup: [{ name: "Aunty Bisi", relationship: "Aunt" }] });
  ctx.zain = await kid(2, "Zain", ctx.other);
});

describe("access", () => {
  it("only the nurse and administrators reach clinic records; parents only see their own children's", async () => {
    for (const u of [ctx.teacher, ctx.principal, ctx.mum, ctx.ada]) {
      for (const path of ["/students?q=ada", "/visits", "/stock", "/stats"]) expect((await get(u, path)).status).toBe(403);
      expect((await visit({}, u)).status).toBe(403);
    }
    expect((await api().get("/api/clinic/visits")).status).toBe(401);
    expect((await get(ctx.admin, "/visits")).status).toBe(200);
    expect((await get(ctx.mum, "/me")).status).toBe(200);
    for (const u of [ctx.teacher, ctx.ada, ctx.nurse]) expect((await get(u, "/me")).status).toBe(403);
  });
});

describe("when a child walks in", () => {
  it("finds the child with their allergy and condition flags", async () => {
    const res = (await get(ctx.nurse, "/students?q=ada")).body.data.students;
    expect(res).toEqual([expect.objectContaining({ name: "Ada Eze", studentId: "STU-1", allergies: "Peanuts (severe)", conditions: "Asthma", medications: "Ventolin inhaler" })]);
    expect((await get(ctx.nurse, "/students?q=a")).body.data.students).toEqual([]);
  });

  it("shows health details, who to call, who may collect them, and history", async () => {
    await visit({ complaint: "Stomach ache" });
    const s = (await get(ctx.nurse, `/students/${ctx.ada.doc._id}`)).body.data;
    expect(s.student).toMatchObject({ bloodGroup: "O+", genotype: "AS", allergies: "Peanuts (severe)" });
    expect(s.contacts).toEqual([expect.objectContaining({ name: "Ngozi Eze", relationship: "Mother", phone: "08031234567" }), expect.objectContaining({ name: "Uncle Tunde", relationship: "Emergency contact" })]);
    expect(s.pickup).toEqual([{ name: "Aunty Bisi", relationship: "Aunt" }]);
    expect(s.visits).toHaveLength(1);
    expect((await get(ctx.nurse, "/students/64b000000000000000000000")).status).toBe(404);
  });
});

describe("recording a visit", () => {
  it("a routine visit is recorded without worrying the family", async () => {
    const res = await visit({ symptoms: "Mild, no fever", temperature: 36.8, assessment: "Dehydrated", treatment: "Water and rest" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.visit).toMatchObject({ complaint: "Headache", temperature: 36.8, outcome: "returned_to_class", parentNotifiedAt: null });
    expect(await note(ctx.mum)).toHaveLength(0);
  });

  it("tells the family when the child is sent home, referred, given medicine, or has a fever", async () => {
    await visit({ outcome: "sent_home", complaint: "Vomiting", treatment: "Please collect them." });
    await visit({ outcome: "referred", complaint: "Suspected sprain" });
    await visit({ complaint: "Cough", medications: [{ name: "Cough syrup", dose: "5ml" }] });
    await visit({ complaint: "Feeling hot", temperature: 38.4, outcome: "rested" });
    const titles = (await note(ctx.mum)).map((n) => n.title);
    expect(titles).toEqual(["Ada is being sent home", "Ada has been referred for medical care", "Ada visited the sick bay", "Ada visited the sick bay"]);
    const bodies = (await note(ctx.mum)).map((n) => n.body);
    expect(bodies[0]).toMatch(/is being sent home\. Please collect them\./);
    expect(bodies[2]).toMatch(/Given: Cough syrup 5ml\./);
    expect(bodies[3]).toMatch(/Temperature 38\.4°C\./);
    expect(await note(ctx.other)).toHaveLength(0);
    expect((await ClinicVisit.find({ complaint: "Cough" }))[0].parentNotifiedAt).toBeInstanceOf(Date);
  });

  it("an emergency says so plainly, and respects a parent's SMS choice", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.mum.h).send({ preferences: { health: { sms: true } } });
    await visit({ outcome: "emergency", complaint: "Collapsed in PE" });
    const [n] = await note(ctx.mum);
    expect(n.title).toBe("Urgent: please call the school about Ada");
    expect((await Delivery.findOne({ user: ctx.mum.user._id, channel: "sms" })).body).toMatch(/URGENT: Ada was taken ill at school\. Please call the school now\./);
  });

  it("validates what's recorded", async () => {
    expect((await visit({ complaint: "" })).status).toBe(400);
    expect((await visit({ outcome: "teleported" })).status).toBe(400);
    expect((await visit({ temperature: 60 })).status).toBe(400);
    expect((await visit({ visitedAt: new Date(Date.now() + 3600_000).toISOString() })).status).toBe(400);
    expect((await visit({ medications: [{ name: "" }] })).status).toBe(400);
    await Student.updateOne({ _id: ctx.zain.doc._id }, { status: "withdrawn" });
    expect((await visit({ studentId: String(ctx.zain.doc._id) })).status).toBe(400);
    expect(await ClinicVisit.countDocuments()).toBe(0);
  });

  it("can be recorded for an earlier time today", async () => {
    const earlier = new Date(Date.now() - 2 * 3600_000).toISOString();
    expect((await visit({ visitedAt: earlier })).body.data.visit.visitedAt).toBe(earlier);
  });
});

describe("medicine stock", () => {
  const stock = async (over = {}) => (await post(ctx.nurse, "/stock", { name: "Paracetamol 500mg", unit: "tablets", quantity: 20, reorderLevel: 5, ...over })).body.data.item;

  it("giving medicine takes it out of stock and leaves a trail", async () => {
    const p = await stock();
    const res = await visit({ complaint: "Headache", medications: [{ name: "Paracetamol 500mg", dose: "1 tablet", stockItem: p.id, quantity: 1 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const item = await ClinicStockItem.findById(p.id);
    expect(item.quantity).toBe(19);
    expect(item.log.map((l) => [l.delta, l.reason])).toEqual([[20, "Opening stock"], [-1, "Given at a clinic visit"]]);
  });

  it("refuses to give more than there is, saving nothing, and puts back what it had already taken", async () => {
    const p = await stock({ quantity: 3 });
    const q = await stock({ name: "Ibuprofen", quantity: 1 });
    const res = await visit({ medications: [{ name: p.name, stockItem: p.id, quantity: 2 }, { name: q.name, stockItem: q.id, quantity: 5 }] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Only 1 tablets of Ibuprofen left, not 5/);
    expect(await ClinicVisit.countDocuments()).toBe(0);
    expect((await ClinicStockItem.findById(p.id)).quantity).toBe(3); // restored
  });

  it("won't give expired medicine or something not on the list", async () => {
    const old = await stock({ name: "Old syrup", expiryDate: ymd(-3) });
    const res = await visit({ medications: [{ name: old.name, stockItem: old.id, quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/has expired/);
    expect((await visit({ medications: [{ name: "Ghost", stockItem: "64b000000000000000000000", quantity: 1 }] })).status).toBe(400);
    expect((await ClinicStockItem.findById(old.id)).quantity).toBe(20);
  });

  it("two nurses can't both take the last tablets", async () => {
    const p = await stock({ quantity: 1 });
    const rs = await Promise.all([visit({ medications: [{ name: p.name, stockItem: p.id, quantity: 1 }] }), visit({ medications: [{ name: p.name, stockItem: p.id, quantity: 1 }] }, ctx.nurse2)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await ClinicStockItem.findById(p.id)).quantity).toBe(0);
  });

  it("keeps a list, adjusts it with a reason, never below zero, and flags low and expiring items", async () => {
    const p = await stock({ quantity: 6, reorderLevel: 5, expiryDate: ymd(10) });
    expect((await post(ctx.nurse, "/stock", { name: "Paracetamol 500mg" })).status).toBe(409);
    expect((await post(ctx.nurse, `/stock/${p.id}/adjust`, { delta: 20, reason: "Delivery from pharmacy" })).body.data.item.quantity).toBe(26);
    expect((await post(ctx.nurse, `/stock/${p.id}/adjust`, { delta: -30, reason: "Spillage" })).status).toBe(400);
    expect((await post(ctx.nurse, `/stock/${p.id}/adjust`, { delta: -24, reason: "Disposed, damaged" })).body.data.item).toMatchObject({ quantity: 2, low: true });
    expect((await post(ctx.nurse, `/stock/${p.id}/adjust`, { delta: 5, reason: "" })).status).toBe(400);
    expect((await post(ctx.nurse, `/stock/${p.id}/adjust`, { delta: 0, reason: "Nothing" })).status).toBe(400);
    const list = (await get(ctx.nurse, "/stock")).body.data;
    expect(list.alerts.map((a) => a.kind).sort()).toEqual(["expiry", "low"]);
    expect((await patch(ctx.nurse, `/stock/${p.id}`, { reorderLevel: 1 })).body.data.item.low).toBe(false);
  });

  it("reminds the nurse and administrators once a week about low stock, and 30, 7 and 0 days before expiry", async () => {
    const p = await stock({ quantity: 2, reorderLevel: 5, expiryDate: ymd(30) });
    await runClinicReminders();
    await runClinicReminders();
    expect((await note(ctx.nurse)).map((n) => n.title).sort()).toEqual(["Low stock: Paracetamol 500mg", "Paracetamol 500mg expires in 30 days"]);
    expect(await note(ctx.admin)).toHaveLength(2);
    expect(await note(ctx.teacher)).toHaveLength(0);
    await ClinicStockItem.updateOne({ _id: p.id }, { expiryDate: days(29), quantity: 50 });
    await runClinicReminders();
    expect(await note(ctx.nurse)).toHaveLength(2); // 29 days isn't a reminder day, and stock is fine now
    await ClinicStockItem.updateOne({ _id: p.id }, { expiryDate: days(7) });
    await runClinicReminders();
    expect((await note(ctx.nurse)).map((n) => n.title)).toContain("Paracetamol 500mg expires in 7 days");
  });
});

describe("corrections", () => {
  it("whoever recorded it can correct the wording within a day; medicines and stock can't be changed", async () => {
    const p = (await post(ctx.nurse, "/stock", { name: "Paracetamol", quantity: 10 })).body.data.item;
    const v = (await visit({ medications: [{ name: "Paracetamol", stockItem: p.id, quantity: 1 }] })).body.data.visit;
    const res = await patch(ctx.nurse, `/visits/${v._id}`, { treatment: "Water, rest and paracetamol", outcome: "rested", medications: [] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.visit).toMatchObject({ treatment: "Water, rest and paracetamol", outcome: "rested" });
    expect(res.body.data.visit.editedAt).toBeTruthy();
    expect(res.body.data.visit.medications).toHaveLength(1); // untouched
  });

  it("another nurse can't, after a day nobody but an administrator can, and nothing can be deleted", async () => {
    const v = (await visit()).body.data.visit;
    expect((await patch(ctx.nurse2, `/visits/${v._id}`, { notes: "x" })).status).toBe(403);
    await ClinicVisit.collection.updateOne({ _id: new mongoose.Types.ObjectId(v._id) }, { $set: { createdAt: new Date(Date.now() - 2 * DAY) } }); // createdAt is immutable through Mongoose
    expect((await patch(ctx.nurse, `/visits/${v._id}`, { notes: "x" })).status).toBe(403);
    expect((await patch(ctx.admin, `/visits/${v._id}`, { notes: "Added by admin" })).status).toBe(200);
    expect((await api().delete(`/api/clinic/visits/${v._id}`).set(ctx.admin.h)).status).toBe(404); // no such route: records are kept
  });

  it("the family can be told afterwards, once", async () => {
    const v = (await visit()).body.data.visit;
    expect(await note(ctx.mum)).toHaveLength(0);
    expect((await post(ctx.nurse, `/visits/${v._id}/notify`)).body.data.notified).toBe(1);
    expect((await post(ctx.nurse, `/visits/${v._id}/notify`)).body.data.notified).toBe(0);
    expect(await note(ctx.mum)).toHaveLength(1);
  });
});

describe("the visit log", () => {
  it("shows today's visits by default, any day on request, and a child's whole history", async () => {
    await visit({ complaint: "Headache" });
    await visit({ complaint: "Cut finger", outcome: "rested" }, ctx.nurse2);
    await visit({ studentId: String(ctx.zain.doc._id), complaint: "Nosebleed" });
    const old = (await visit({ complaint: "Old one" })).body.data.visit;
    await ClinicVisit.updateOne({ _id: old._id }, { visitedAt: new Date(Date.now() - 3 * DAY) });
    const today = (await get(ctx.nurse, "/visits")).body.data.items;
    expect(today.map((v) => v.complaint).sort()).toEqual(["Cut finger", "Headache", "Nosebleed"]);
    expect(today.find((v) => v.complaint === "Cut finger")).toMatchObject({ student: { name: "Ada Eze" }, recordedBy: "Other Nurse" });
    expect((await get(ctx.nurse, `/visits?date=${new Date(Date.now() - 3 * DAY).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" })}`)).body.data.items.map((v) => v.complaint)).toEqual(["Old one"]);
    expect((await get(ctx.nurse, `/visits?student=${ctx.ada.doc._id}`)).body.data.items).toHaveLength(3);
    expect((await get(ctx.nurse, "/visits?outcome=rested")).body.data.items).toHaveLength(1);
  });
});

describe("immunisations", () => {
  it("are recorded, shown to the nurse and the parent, and removable if entered in error", async () => {
    const add = await post(ctx.nurse, `/students/${ctx.ada.doc._id}/immunisations`, { vaccine: "Measles", dose: "2", dateGiven: "2025-03-14", batch: "B123" });
    expect(add.status, JSON.stringify(add.body)).toBe(201);
    expect((await post(ctx.nurse, `/students/${ctx.ada.doc._id}/immunisations`, { vaccine: "", dateGiven: "2025-03-14" })).status).toBe(400);
    expect((await post(ctx.nurse, `/students/${ctx.ada.doc._id}/immunisations`, { vaccine: "Typhoid", dateGiven: "yesterday" })).status).toBe(400);
    const summary = (await get(ctx.nurse, `/students/${ctx.ada.doc._id}`)).body.data.immunisations;
    expect(summary).toEqual([expect.objectContaining({ vaccine: "Measles", dose: "2", dateGiven: "2025-03-14", batch: "B123" })]);
    expect((await get(ctx.mum, "/me")).body.data.children[0].immunisations[0].vaccine).toBe("Measles");
    expect((await api().delete(`/api/clinic/immunisations/${add.body.data.id}`).set(ctx.nurse.h)).status).toBe(200);
    expect((await get(ctx.nurse, `/students/${ctx.ada.doc._id}`)).body.data.immunisations).toEqual([]);
    expect((await post(ctx.nurse, "/students/64b000000000000000000000/immunisations", { vaccine: "x", dateGiven: "2025-01-01" })).status).toBe(404);
  });
});

describe("what a parent sees", () => {
  it("their own children's visits and vaccinations, without the nurse's private notes, and nobody else's", async () => {
    await visit({ complaint: "Headache", assessment: "Dehydrated", notes: "Mentioned trouble at home", treatment: "Water" });
    await visit({ studentId: String(ctx.zain.doc._id), complaint: "Nosebleed" });
    const me = (await get(ctx.mum, "/me")).body.data.children;
    expect(me).toHaveLength(1);
    expect(me[0].visits).toEqual([expect.objectContaining({ complaint: "Headache", assessment: "Dehydrated", treatment: "Water" })]);
    expect(JSON.stringify(me)).not.toMatch(/trouble at home|Nosebleed/);
    expect(me[0].visits[0].notes).toBeUndefined();
  });
});

describe("patterns", () => {
  it("counts visits per day, common complaints, outcomes and children who keep coming back", async () => {
    for (let i = 0; i < 3; i++) await visit({ complaint: "Headache" });
    await visit({ studentId: String(ctx.zain.doc._id), complaint: "headache", outcome: "sent_home" });
    const s = (await get(ctx.nurse, "/stats")).body.data;
    expect(s.today).toBe(4);
    expect(s.perDay[0].visits).toBe(4);
    expect(s.complaints[0]).toEqual({ complaint: "headache", visits: 4 });
    expect(s.outcomes).toEqual({ returned_to_class: 3, sent_home: 1 });
    expect(s.frequentVisitors).toEqual([{ student: expect.objectContaining({ name: "Ada Eze" }), visits: 3 }]);
  });
});
