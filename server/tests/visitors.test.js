import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Visitor from "../models/Visitor.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const inOneHour = () => new Date(Date.now() + 3_600_000).toISOString();
const expect_ = (u, over = {}) => api().post("/api/visitors/expect").set(u.h).send({ name: "Mr Obi", purpose: "meeting", expectedAt: inOneHour(), ...over });
const checkIn = (over = {}) => api().post("/api/visitors/check-in").set(ctx.gate.h).send({ name: "Mr Obi", purpose: "meeting", ...over });
const desk = async () => (await api().get("/api/visitors/desk").set(ctx.gate.h)).body.data;

beforeEach(async () => {
  const mum = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", phone: "08031234567" });
  const teacher = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Tutor" });
  const gate = await as(ROLES.GATE_OFFICER, { firstName: "Musa", lastName: "Gate" });
  const admin = await as(ROLES.ADMIN);
  const u = await createUser(ROLES.STUDENT, { firstName: "Ada", lastName: "Eze", email: "k1@students.school.local" });
  const ada = await Student.create({ user: u._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: mum.user._id, relationship: "Mother" }], authorisedPickup: [{ name: "Aunty Ife", relationship: "Aunt", phone: "08099999999" }] });
  ctx = { mum, teacher, gate, admin, ada };
});

describe("who can use the gate", () => {
  it("gate staff and leaders run the desk; teachers, parents and students can't; anonymous callers get 401", async () => {
    expect((await api().get("/api/visitors/desk").set(ctx.gate.h)).status).toBe(200);
    expect((await api().get("/api/visitors/desk").set(ctx.admin.h)).status).toBe(200);
    expect((await api().get("/api/visitors/desk").set(ctx.teacher.h)).status).toBe(403);
    expect((await api().get("/api/visitors/desk").set(ctx.mum.h)).status).toBe(403);
    expect((await api().get("/api/visitors/desk")).status).toBe(401);
    expect((await api().post("/api/visitors/check-in").set(ctx.teacher.h).send({ name: "x", purpose: "meeting" })).status).toBe(403);
  });
});

describe("expecting a visitor", () => {
  it("any member of staff can tell the gate, who then sees them under 'expected today'", async () => {
    expect((await expect_(ctx.teacher, { name: "Mrs Bello", organisation: "Books Ltd", purpose: "delivery" })).status).toBe(201);
    const d = await desk();
    expect(d.expected).toHaveLength(1);
    expect(d.expected[0]).toMatchObject({ name: "Mrs Bello", organisation: "Books Ltd", purpose: "delivery", status: "expected", host: { name: "Ade Tutor" } });
    expect(d.onSite).toHaveLength(0);
  });
  it("parents can't, and the date can't be in the past", async () => {
    expect((await expect_(ctx.mum)).status).toBe(403);
    expect((await expect_(ctx.teacher, { expectedAt: "2020-01-01T10:00:00Z" })).status).toBe(400);
    expect((await expect_(ctx.teacher, { name: "" })).status).toBe(400);
  });
  it("the host sees their own visitors, and can cancel an expected visit; others can't", async () => {
    await expect_(ctx.teacher);
    const id = String((await Visitor.findOne())._id);
    expect((await api().get("/api/visitors/mine").set(ctx.teacher.h)).body.data.items).toHaveLength(1);
    const other = await as(ROLES.TEACHER);
    expect((await api().get("/api/visitors/mine").set(other.h)).body.data.items).toHaveLength(0);
    expect((await api().post(`/api/visitors/${id}/cancel`).set(other.h)).status).toBe(403);
    expect((await api().post(`/api/visitors/${id}/cancel`).set(ctx.teacher.h)).status).toBe(200);
    expect((await desk()).expected).toHaveLength(0);
  });
});

describe("signing in and out", () => {
  it("signs a walk-in in with a badge, shows them on site, and signs them out", async () => {
    const res = await checkIn({ organisation: "Acme", vehiclePlate: "abc 123", idType: "national_id", idLast4: "4821", hostId: String(ctx.teacher.user._id) });
    expect(res.status).toBe(201);
    expect(res.body.data.visitor).toMatchObject({ status: "on_site", badge: expect.stringMatching(/^V-\d{4}$/), vehiclePlate: "ABC 123", idLast4: "4821", host: { name: "Ade Tutor" } });
    expect((await desk()).onSite).toHaveLength(1);
    const id = res.body.data.visitor._id;
    expect((await api().post(`/api/visitors/${id}/check-out`).set(ctx.gate.h)).status).toBe(200);
    const d = await desk();
    expect(d.onSite).toHaveLength(0);
    expect(d.leftToday).toBe(1);
    expect((await api().post(`/api/visitors/${id}/check-out`).set(ctx.gate.h)).status).toBe(409); // not signed in any more
  });
  it("tells the host their visitor has arrived", async () => {
    await checkIn({ hostId: String(ctx.teacher.user._id) });
    const n = await Notification.findOne({ user: ctx.teacher.user._id, category: "visitors" });
    expect(n.title).toBe("Your visitor has arrived");
    expect(n.body).toMatch(/Mr Obi is at the gate/);
  });
  it("signs in someone who was expected, using their record, once", async () => {
    await expect_(ctx.teacher, { name: "Mrs Bello" });
    const id = String((await Visitor.findOne())._id);
    const r = await checkIn({ visitorId: id, name: "Mrs Bello", hostId: String(ctx.teacher.user._id), idType: "passport" });
    expect(r.status).toBe(201);
    expect(await Visitor.countDocuments()).toBe(1); // the same record, not a second one
    expect((await checkIn({ visitorId: id, name: "Mrs Bello" })).status).toBe(409);
  });
  it("rejects a sign-in with no name, no purpose, or more than the last four digits of an ID", async () => {
    expect((await checkIn({ name: "" })).status).toBe(400);
    expect((await api().post("/api/visitors/check-in").set(ctx.gate.h).send({ name: "A B" })).status).toBe(400);
    expect((await checkIn({ idType: "passport", idLast4: "123456789" })).status).toBe(400);
  });
  it("turns away an expected visitor with a reason, but not someone already inside", async () => {
    await expect_(ctx.teacher);
    const id = String((await Visitor.findOne())._id);
    expect((await api().post(`/api/visitors/${id}/deny`).set(ctx.gate.h).send({ reason: "" })).status).toBe(400);
    expect((await api().post(`/api/visitors/${id}/deny`).set(ctx.gate.h).send({ reason: "Not on the approved list" })).status).toBe(200);
    expect((await Visitor.findById(id)).status).toBe("denied");
    const inside = (await checkIn()).body.data.visitor._id;
    expect((await api().post(`/api/visitors/${inside}/deny`).set(ctx.gate.h).send({ reason: "Too late" })).status).toBe(409);
  });
});

describe("collecting a student", () => {
  it("lists who may collect: the guardians and the people the family named", async () => {
    const r = await api().get(`/api/visitors/collectors/${ctx.ada._id}`).set(ctx.gate.h);
    expect(r.body.data.student.name).toBe("Ada Eze");
    expect(r.body.data.people.map((p) => [p.name, p.source])).toEqual([["Ngozi Eze", "guardian"], ["Aunty Ife", "named"]]);
  });
  it("an authorised person is verified, and the family is told the child is being collected", async () => {
    const people = (await api().get(`/api/visitors/collectors/${ctx.ada._id}`).set(ctx.gate.h)).body.data.people;
    const aunt = people.find((p) => p.source === "named");
    const r = await checkIn({ name: "", purpose: "collect_student", studentId: String(ctx.ada._id), collectorKey: aunt.key });
    expect(r.status).toBe(201);
    expect(r.body.data.visitor).toMatchObject({ name: "Aunty Ife", collectorVerified: true, collectorRelationship: "Aunt", student: { name: "Ada Eze" } });
    const n = await Notification.findOne({ user: ctx.mum.user._id, category: "visitors" });
    expect(n.title).toBe("Ada is being collected");
    expect(n.body).toContain("Aunty Ife");
  });
  it("someone not on the list is refused unless the gate confirms, and then the family gets an urgent notice", async () => {
    const blocked = await checkIn({ name: "Stranger Danger", purpose: "collect_student", studentId: String(ctx.ada._id) });
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/isn't on this student's authorised list/);
    expect(await Visitor.countDocuments()).toBe(0);
    const forced = await checkIn({ name: "Stranger Danger", purpose: "collect_student", studentId: String(ctx.ada._id), override: true });
    expect(forced.status).toBe(201);
    expect(forced.body.data.visitor.collectorVerified).toBe(false);
    const n = await Notification.findOne({ user: ctx.mum.user._id, category: "visitors" });
    expect(n.title).toBe("Someone not on your list is collecting Ada");
  });
  it("needs a student, and a key that really belongs to that student's list", async () => {
    expect((await checkIn({ purpose: "collect_student" })).status).toBe(400);
    expect((await checkIn({ purpose: "collect_student", studentId: String(ctx.ada._id), collectorKey: "p:9" })).status).toBe(400);
    expect((await api().get("/api/visitors/collectors/507f1f77bcf86cd799439011").set(ctx.gate.h)).status).toBe(404);
  });
});

describe("the log, and old records", () => {
  it("searches by name, badge and plate and filters by status", async () => {
    await checkIn({ name: "Alpha One", vehiclePlate: "KJA 111" });
    const b = (await checkIn({ name: "Beta Two" })).body.data.visitor;
    await api().post(`/api/visitors/${b._id}/check-out`).set(ctx.gate.h);
    const q = (s) => api().get(`/api/visitors?${s}`).set(ctx.gate.h).then((r) => r.body.data.items.map((i) => i.name));
    expect(await q("search=alpha")).toEqual(["Alpha One"]);
    expect(await q("search=kja")).toEqual(["Alpha One"]);
    expect(await q(`search=${b.badge}`)).toEqual(["Beta Two"]);
    expect(await q("status=left")).toEqual(["Beta Two"]);
    const today = new Date().toISOString().slice(0, 10);
    expect((await q(`from=${today}&to=${today}`)).length).toBe(2);
  });
  it("flags someone still signed in from an earlier day", async () => {
    const v = (await checkIn()).body.data.visitor;
    await Visitor.updateOne({ _id: v._id }, { $set: { checkedInAt: new Date(Date.now() - 2 * 864e5) } });
    expect((await desk()).onSite[0].stale).toBe(true);
  });
  it("removes personal details from old visits when an administrator runs the clean-up, keeping the record", async () => {
    const old = (await checkIn({ name: "Old Visitor", phone: "0803", vehiclePlate: "OLD 1", idLast4: "1234", organisation: "Gone Ltd" })).body.data.visitor;
    await api().post(`/api/visitors/${old._id}/check-out`).set(ctx.gate.h);
    await Visitor.updateOne({ _id: old._id }, { $set: { checkedInAt: new Date(Date.now() - 400 * 864e5) } });
    const recent = (await checkIn({ name: "Recent Visitor" })).body.data.visitor;
    await api().post(`/api/visitors/${recent._id}/check-out`).set(ctx.gate.h);
    expect((await api().post("/api/visitors/purge").set(ctx.gate.h).send({ months: 12 })).status).toBe(403); // gate staff can't
    expect((await api().post("/api/visitors/purge").set(ctx.admin.h).send({ months: 3 })).status).toBe(400); // too short
    const done = await api().post("/api/visitors/purge").set(ctx.admin.h).send({ months: 12 });
    expect(done.body.data.anonymised).toBe(1);
    const o = await Visitor.findById(old._id).lean();
    expect(o).toMatchObject({ name: "Visitor", anonymised: true, purpose: "meeting", status: "left" });
    expect(o.phone ?? o.vehiclePlate ?? o.idLast4 ?? o.organisation).toBeUndefined();
    expect((await Visitor.findById(recent._id)).name).toBe("Recent Visitor");
  });
});

describe("a gate officer account", () => {
  it("can sign in and has no access to anything else", async () => {
    expect((await api().get("/api/auth/me").set(ctx.gate.h)).body.data.user.role).toBe("gate_officer");
    expect((await api().get("/api/students").set(ctx.gate.h)).status).toBe(403);
    expect((await api().get("/api/finance/summary").set(ctx.gate.h)).status).toBe(403);
  });
});

describe("finding the child at the gate", () => {
  it("searches by name or number, needs two characters, and is for the gate only", async () => {
    const find = (u, s) => api().get(`/api/visitors/students?search=${s}`).set(u.h);
    expect((await find(ctx.gate, "Ada")).body.data.students).toEqual([{ id: String(ctx.ada._id), name: "Ada Eze", studentId: "STU-1", className: "" }]);
    expect((await find(ctx.gate, "stu-1")).body.data.students).toHaveLength(1);
    expect((await find(ctx.gate, "A")).body.data.students).toEqual([]);
    expect((await find(ctx.gate, "nobody")).body.data.students).toEqual([]);
    expect((await find(ctx.teacher, "Ada")).status).toBe(403);
  });
});
