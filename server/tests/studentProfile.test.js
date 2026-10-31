import { describe, it, expect, beforeEach, afterAll } from "vitest";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Invoice from "../models/Invoice.js";
import Attendance from "../models/Attendance.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
let ctx;

const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const teacherWithStaff = async (first) => ({ ...(await as(ROLES.TEACHER, { firstName: first, lastName: "Teacher" })), staff: null });

afterAll(() => fs.rmSync(path.resolve("uploads", "students"), { recursive: true, force: true }));

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true,
    terms: [{ name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) }],
  });
  await settings.save();
  const year = settings.academicYears[0];
  const term = year.terms[0];

  const ade = await teacherWithStaff("Ade");
  ade.staff = await Staff.create({ user: ade.user._id, staffId: "STF-1" });
  const bisi = await teacherWithStaff("Bisi"); // teaches the same class
  bisi.staff = await Staff.create({ user: bisi.user._id, staffId: "STF-2" });
  const outsider = await teacherWithStaff("Chika"); // teaches a different class
  outsider.staff = await Staff.create({ user: outsider.user._id, staffId: "STF-3" });

  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const [klass, other] = await Class.create([
    { name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: ade.staff._id,
      subjects: [{ subject: maths._id, teacher: ade.staff._id }] },
    { name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, subjects: [{ subject: maths._id, teacher: outsider.staff._id }] },
  ]);
  await Class.updateOne({ _id: klass._id }, { $push: { subjects: { subject: (await Subject.create({ name: "English", code: "ENG" }))._id, teacher: bisi.staff._id } } });

  const parent = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", phone: "08031234567" });
  const stranger = await as(ROLES.PARENT);
  const mk = async (n, first, last, c, extra = {}, guardian = parent.user) => {
    const u = await createUser(ROLES.STUDENT, { firstName: first, lastName: last });
    const doc = await Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-03-15"), gender: "female", class: c._id, yearGroup: c.yearGroup,
      guardians: [{ parent: guardian._id, relationship: "Mother", isPrimary: true }], ...extra });
    return { user: u, doc, h: bearer((await loginAs(u)).token) };
  };
  const child = await mk(1, "Ọlámidé", "Eze", klass, { allergies: "Peanuts", health: { genotype: "SS", conditions: "Asthma", medications: "Ventolin inhaler" } });
  const sibling = await mk(2, "Chidi", "Eze", other);
  const classmate = await mk(3, "Zainab", "Musa", klass, {}, (await createUser(ROLES.PARENT))); // her own, unrelated family

  const admin = await as(ROLES.ADMIN);
  const officer = await as(ROLES.ADMISSIONS_OFFICER);
  const accountant = await as(ROLES.ACCOUNTANT);
  ctx = { year, term, klass, other, maths, ade, bisi, outsider, parent, stranger, child, sibling, classmate, admin, officer, accountant };
});

const profile = (h, id = ctx.child.doc._id) => api().get(`/api/students/${id}/profile`).set(h);

describe("who can open a profile", () => {
  it("lets leadership, the student's teachers and guardians in", async () => {
    for (const who of [ctx.admin, ctx.officer, ctx.ade, ctx.bisi, ctx.parent]) expect((await profile(who.h)).status).toBe(200);
    expect((await api().get("/api/students/me/profile").set(ctx.child.h)).status).toBe(200);
  });

  it("keeps everyone else out", async () => {
    expect((await profile(ctx.outsider.h)).status).toBe(403); // teaches another class
    expect((await profile(ctx.stranger.h)).status).toBe(403); // someone else's child
    expect((await profile(ctx.classmate.h)).status).toBe(403); // another student
    expect((await profile(ctx.accountant.h)).status).toBe(403);
    expect((await api().get(`/api/students/${ctx.child.doc._id}/profile`)).status).toBe(401);
    expect((await api().get("/api/students/me/profile").set(ctx.parent.h)).status).toBe(403);
  });
});

describe("what each role sees", () => {
  it("gives a teacher medical alerts and behaviour but never fees or documents", async () => {
    const { data } = (await profile(ctx.bisi.h)).body;
    expect(data.access).toMatchObject({ health: true, behaviour: true, documents: false, fees: false, canRecordBehaviour: true, canEditHealth: false });
    expect(data.alerts.map((a) => a.text)).toEqual(expect.arrayContaining(["Peanuts", "Asthma", "Sickle cell (genotype SS)", "Ventolin inhaler"]));
    expect(data.overview.fees).toBeNull();
    expect(data.overview.documentsCount).toBeNull();
    expect(data.guardians[0]).toMatchObject({ name: "Ngozi Eze", phone: "08031234567", relationship: "Mother" });
  });

  it("gives the admissions office health and documents but not behaviour or fees", async () => {
    const { data } = (await profile(ctx.officer.h)).body;
    expect(data.access).toMatchObject({ health: true, documents: true, behaviour: false, fees: false, canEditHealth: true, canManageDocuments: true });
    expect(data.overview.behaviour).toBeNull();
  });

  it("gives a parent everything about their own child, including fees and siblings", async () => {
    await Invoice.create({
      invoiceNumber: "INV-1", student: ctx.child.doc._id, academicYearId: ctx.year._id, academicYearLabel: "2026/2027",
      termId: ctx.term._id, termLabel: "Term 1", items: [{ name: "Tuition", amount: 500000 }], totalAmount: 500000, amountPaid: 200000, dueDate: new Date(Date.now() + DAY),
    });
    const { data } = (await profile(ctx.parent.h)).body;
    expect(data.access).toMatchObject({ health: true, behaviour: true, documents: true, fees: true, canEditHealth: true, canRecordBehaviour: false });
    expect(data.overview.fees).toEqual({ currency: "NGN", outstanding: 300000 });
    expect(data.siblings.map((s) => s.name)).toEqual(["Chidi Eze"]);
    expect(data.siblings[0].className).toBe("Year 8 Blue");
  });

  it("shows a student their own profile without fees, documents or family details", async () => {
    const { data } = (await api().get("/api/students/me/profile").set(ctx.child.h)).body;
    expect(data.student.name).toBe("Ọlámidé Eze");
    expect(data.access).toMatchObject({ fees: false, documents: false, family: false, familyView: true });
    expect(data.guardians).toEqual([]);
    expect(data.siblings).toEqual([]);
    expect(data.student.loginEmail).toBeUndefined();
  });

  it("reports class, age, attendance and current-term performance from approved results only", async () => {
    await Attendance.create([
      { student: ctx.child.doc._id, class: ctx.klass._id, date: new Date(Date.now() - 2 * DAY), status: "present", markedBy: ctx.ade.user._id },
      { student: ctx.child.doc._id, class: ctx.klass._id, date: new Date(Date.now() - 3 * DAY), status: "absent", markedBy: ctx.ade.user._id },
    ]);
    const mk = (name, status) => Assessment.create({
      class: ctx.klass._id, subject: ctx.maths._id, teacher: ctx.ade.staff._id, createdBy: ctx.ade.user._id, academicYearId: ctx.year._id,
      academicYearLabel: "2026/2027", termId: ctx.term._id, termLabel: "Term 1", name, type: "exam", maxScore: 100, weight: 100, status,
    });
    const approved = await mk("Mid-term", "published");
    const draft = await mk("Quiz", "open");
    await Result.create({ assessment: approved._id, student: ctx.child.doc._id, score: 80 });
    await Result.create({ assessment: draft._id, student: ctx.child.doc._id, score: 10 });

    const { data } = (await profile(ctx.admin.h)).body;
    expect(data.student.class).toMatchObject({ name: "Year 7 Gold", teacher: "Ade Teacher" });
    expect(data.student.age).toBeGreaterThanOrEqual(12);
    expect(data.overview.attendance).toMatchObject({ total: 2, present: 1, absent: 1, rate: 50 });
    expect(data.overview.term).toMatchObject({ label: "2026/2027, Term 1", overallAverage: 80, position: 1, classSize: 2 });
  });
});

describe("health details", () => {
  const patch = (h, body, id = ctx.child.doc._id) => api().patch(`/api/students/${id}/health`).set(h).send(body);

  it("lets a parent keep their child's health record current", async () => {
    const res = await patch(ctx.parent.h, {
      bloodGroup: "O+", genotype: "AA", allergies: "Peanuts, eggs", doctorName: "Dr Bello", doctorPhone: "08011112222",
      authorisedPickup: [{ name: "Uncle Tunde", relationship: "Uncle", phone: "08099998888" }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.health).toMatchObject({ bloodGroup: "O+", genotype: "AA", allergies: "Peanuts, eggs", doctorName: "Dr Bello" });
    const saved = (await profile(ctx.admin.h)).body.data;
    expect(saved.health.authorisedPickup).toHaveLength(1);
    expect(saved.health.updatedAt).toBeTruthy();
    expect(saved.alerts.map((a) => a.text)).not.toContain("Sickle cell (genotype SS)"); // genotype changed to AA
  });

  it("lets the office and leadership edit, but not teachers, students or other parents", async () => {
    expect((await patch(ctx.officer.h, { conditions: "Eczema" })).status).toBe(200);
    expect((await patch(ctx.admin.h, { conditions: "Eczema" })).status).toBe(200);
    expect((await patch(ctx.ade.h, { conditions: "x" })).status).toBe(403);
    expect((await patch(ctx.child.h, { conditions: "x" })).status).toBe(403);
    expect((await patch(ctx.stranger.h, { conditions: "x" })).status).toBe(403);
  });

  it("validates input and can clear a field", async () => {
    expect((await patch(ctx.parent.h, { genotype: "ZZ" })).status).toBe(400);
    expect((await patch(ctx.parent.h, { bloodGroup: "Q+" })).status).toBe(400);
    const many = Array.from({ length: 7 }, (_, i) => ({ name: `P${i}` }));
    expect((await patch(ctx.parent.h, { authorisedPickup: many })).status).toBe(400);
    expect((await patch(ctx.parent.h, { authorisedPickup: [{ name: "" }] })).status).toBe(400);
    await patch(ctx.parent.h, { allergies: "" });
    expect((await profile(ctx.parent.h)).body.data.health.allergies).toBe("");
  });
});

describe("behaviour records", () => {
  const record = (h, body, id = ctx.child.doc._id) => api().post(`/api/students/${id}/behaviour`).set(h).send(body);
  const list = (h, id = ctx.child.doc._id) => api().get(`/api/students/${id}/behaviour`).set(h);

  it("signs points by kind: merits add, concerns and sanctions subtract", async () => {
    const merit = await record(ctx.ade.h, { kind: "merit", category: "kindness", points: 3, description: "Helped a new student settle in" });
    const concern = await record(ctx.ade.h, { kind: "concern", category: "punctuality", points: 2, description: "Late three times this week" });
    const sanction = await record(ctx.admin.h, { kind: "sanction", category: "conduct", points: 5, description: "Detention for disrupting an exam" });
    expect([merit, concern, sanction].map((r) => r.status)).toEqual([201, 201, 201]);
    expect(merit.body.data.record.points).toBe(3);
    expect(concern.body.data.record.points).toBe(-2);
    expect(sanction.body.data.record.points).toBe(-5);
    const { overview } = (await profile(ctx.admin.h)).body.data;
    expect(overview.behaviour).toMatchObject({ merits: 3, concerns: 7, net: -4 });
  });

  it("limits who may record, and for which students", async () => {
    const body = { kind: "merit", points: 1, description: "Great effort in class" };
    expect((await record(ctx.bisi.h, body)).status).toBe(201);
    expect((await record(ctx.outsider.h, body)).status).toBe(403); // not their student
    expect((await record(ctx.parent.h, body)).status).toBe(403);
    expect((await record(ctx.child.h, body)).status).toBe(403);
    expect((await record(ctx.officer.h, body)).status).toBe(403);
  });

  it("validates the entry", async () => {
    expect((await record(ctx.ade.h, { kind: "merit", description: "ab" })).status).toBe(400);
    expect((await record(ctx.ade.h, { kind: "merit", points: 50, description: "Way too many points" })).status).toBe(400);
    expect((await record(ctx.ade.h, { kind: "praise", description: "Not a kind" })).status).toBe(400);
    const tomorrow = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
    const res = await record(ctx.ade.h, { kind: "merit", description: "Future dated", date: tomorrow });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/future/);
  });

  it("never shows staff-only notes to students or parents, including in totals", async () => {
    await record(ctx.ade.h, { kind: "concern", points: 4, description: "Safeguarding context: see DSL notes", staffOnly: true });
    await record(ctx.ade.h, { kind: "merit", points: 2, description: "Won the maths challenge" });
    for (const h of [ctx.parent.h, ctx.child.h]) {
      const res = await list(h);
      expect(res.body.data.records.map((r) => r.description)).toEqual(["Won the maths challenge"]);
      expect(res.body.data.canRecord).toBe(false);
    }
    const family = (await profile(ctx.parent.h)).body.data.overview.behaviour;
    expect(family).toMatchObject({ merits: 2, concerns: 0 });
    expect(JSON.stringify(family)).not.toMatch(/Safeguarding/);
    expect((await list(ctx.ade.h)).body.data.records).toHaveLength(2);
  });

  it("lets only the author or leadership edit and delete", async () => {
    const made = (await record(ctx.ade.h, { kind: "merit", points: 2, description: "Excellent presentation" })).body.data.record;
    const url = `/api/students/${ctx.child.doc._id}/behaviour/${made._id}`;
    expect((await api().patch(url).set(ctx.bisi.h).send({ description: "Changed by someone else" })).status).toBe(403);
    expect((await api().delete(url).set(ctx.bisi.h)).status).toBe(403);
    const edited = await api().patch(url).set(ctx.ade.h).send({ kind: "concern", points: 1 });
    expect(edited.body.data.record).toMatchObject({ kind: "concern", points: -1 });
    expect((await api().patch(url).set(ctx.admin.h).send({ description: "Reviewed by leadership" })).status).toBe(200);
    expect((await api().delete(url).set(ctx.admin.h)).status).toBe(200);
    expect((await list(ctx.admin.h)).body.data.records).toHaveLength(0);
  });

  it("doesn't let a record be reached through another student's URL", async () => {
    const made = (await record(ctx.ade.h, { kind: "merit", description: "Good work" })).body.data.record;
    const res = await api().delete(`/api/students/${ctx.classmate.doc._id}/behaviour/${made._id}`).set(ctx.admin.h);
    expect(res.status).toBe(404);
  });
});

describe("student documents", () => {
  const upload = (h, fields = {}, file = { content: "%PDF-1.4 birth cert", name: "birth certificate.pdf", type: "application/pdf" }, id = ctx.child.doc._id) => {
    let req = api().post(`/api/students/${id}/documents`).set(h);
    for (const [k, v] of Object.entries({ title: "Birth certificate", category: "birth_certificate", ...fields })) req = req.field(k, String(v));
    return file ? req.attach("file", Buffer.from(file.content), { filename: file.name, contentType: file.type }) : req;
  };
  const list = (h, id = ctx.child.doc._id) => api().get(`/api/students/${id}/documents`).set(h);

  it("lets the office upload, and keeps documents private to staff by default", async () => {
    const res = await upload(ctx.officer.h);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.document).toMatchObject({ title: "Birth certificate", category: "birth_certificate", sharedWithFamily: false, fileName: "birth certificate.pdf" });
    expect(JSON.stringify(res.body)).not.toMatch(/fileKey|uploads/);

    expect((await list(ctx.admin.h)).body.data.documents).toHaveLength(1);
    expect((await list(ctx.parent.h)).body.data.documents).toHaveLength(0); // not shared
    expect((await list(ctx.ade.h)).status).toBe(403); // teachers never see documents
    expect((await list(ctx.child.h)).status).toBe(403);
  });

  it("shares a document with the family only when told to, and streams it back intact", async () => {
    const shared = (await upload(ctx.admin.h, { title: "Admission letter", category: "letter", sharedWithFamily: true }, { content: "%PDF-1.4 Welcome to Ivory Hall", name: "letter.pdf", type: "application/pdf" })).body.data.document;
    const hidden = (await upload(ctx.admin.h, { title: "Immunisation card", category: "immunisation" })).body.data.document;

    const seen = (await list(ctx.parent.h)).body.data;
    expect(seen.documents.map((d) => d.title)).toEqual(["Admission letter"]);
    expect(seen.canUpload).toBe(false);
    expect(seen.documents[0].canDelete).toBe(false);

    const dl = await api().get(`/api/students/${ctx.child.doc._id}/documents/${shared._id}/download`).set(ctx.parent.h).buffer(true).parse((r, cb) => {
      const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => cb(null, Buffer.concat(c)));
    });
    expect(dl.status).toBe(200);
    expect(dl.body.toString()).toBe("%PDF-1.4 Welcome to Ivory Hall");
    expect(dl.headers["content-disposition"]).toMatch(/letter\.pdf/);
    expect(dl.headers["cache-control"]).toMatch(/no-store/);

    // an unshared document looks like it doesn't exist to the family
    expect((await api().get(`/api/students/${ctx.child.doc._id}/documents/${hidden._id}/download`).set(ctx.parent.h)).status).toBe(404);
    expect((await api().get(`/api/students/${ctx.child.doc._id}/documents/${hidden._id}/download`).set(ctx.stranger.h)).status).toBe(403);
  });

  it("only lets the office upload and delete", async () => {
    expect((await upload(ctx.parent.h)).status).toBe(403);
    expect((await upload(ctx.ade.h)).status).toBe(403);
    const doc = (await upload(ctx.admin.h, { sharedWithFamily: true })).body.data.document;
    expect((await api().delete(`/api/students/${ctx.child.doc._id}/documents/${doc._id}`).set(ctx.parent.h)).status).toBe(403);
    expect((await api().delete(`/api/students/${ctx.child.doc._id}/documents/${doc._id}`).set(ctx.officer.h)).status).toBe(200);
    expect((await list(ctx.admin.h)).body.data.documents).toHaveLength(0);
  });

  it("refuses a file whose contents don't match its declared type", async () => {
    const fake = await upload(ctx.admin.h, {}, { content: "MZ this is really an executable", name: "birth.pdf", type: "application/pdf" });
    expect(fake.status).toBe(400);
    expect(fake.body.message).toMatch(/doesn't look like a real pdf file/);
  });

  it("validates the upload", async () => {
    expect((await upload(ctx.admin.h, {}, null)).status).toBe(400); // no file
    expect((await upload(ctx.admin.h, { title: "" })).status).toBe(400);
    expect((await upload(ctx.admin.h, { category: "selfie" })).status).toBe(400);
    const zip = await upload(ctx.admin.h, {}, { content: "PK", name: "x.zip", type: "application/zip" });
    expect(zip.status).toBe(400);
    expect(zip.body.message).toMatch(/PDF, JPG, PNG, DOC or DOCX/);
  });
});

describe("unknown students", () => {
  it("returns 404 rather than leaking existence", async () => {
    const ghost = new mongoose.Types.ObjectId();
    expect((await profile(ctx.admin.h, ghost)).status).toBe(404);
    expect((await api().get(`/api/students/${ghost}/behaviour`).set(ctx.admin.h)).status).toBe(404);
  });
});
