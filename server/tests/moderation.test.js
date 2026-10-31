import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Assessment from "../models/Assessment.js";
import ReportCard from "../models/ReportCard.js";
import { runMigrations } from "../config/migrations.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
let ctx;

const as = async (role, extra) => {
  const user = await createUser(role, extra);
  return { user, h: bearer((await loginAs(user)).token) };
};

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

  const teacher = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" });
  const staff = await Staff.create({ user: teacher.user._id, staffId: "STF-1" });
  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const klass = await Class.create({
    name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label,
    classTeacher: staff._id, subjects: [{ subject: maths._id, teacher: staff._id }],
  });
  const parent = await as(ROLES.PARENT);
  const kids = [];
  for (const [i, [first, last]] of [["Ọlámidé", "Adéṣẹ̀wà"], ["Chidi", "Okeke"], ["Zainab", "Musa"]].entries()) {
    const u = await createUser(ROLES.STUDENT, { firstName: first, lastName: last });
    kids.push({ user: u, doc: await Student.create({
      user: u._id, studentId: `STU-${i + 1}`, dateOfBirth: new Date("2013-01-01"), gender: "male", class: klass._id,
      yearGroup: "Year 7", guardians: [{ parent: parent.user._id }],
    }) });
  }
  const admin = await as(ROLES.ADMIN);
  const student = { h: bearer((await loginAs(kids[0].user)).token) };
  ctx = { year, term, teacher, staff, maths, klass, parent, kids, admin, student };
});

const newAssessment = async (body = {}) =>
  (await api().post("/api/assessments").set(ctx.teacher.h).send({
    classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), termId: String(ctx.term._id),
    name: "Mid-term", type: "exam", maxScore: 100, weight: 100, ...body,
  })).body.data.assessment;
const enter = (id, h, scores = [80, 60, 40]) =>
  api().post(`/api/assessments/${id}/results`).set(h).send({ entries: ctx.kids.slice(0, scores.length).map((k, i) => ({ studentId: String(k.doc._id), score: scores[i] })) });
const act = (id, action, h, body = {}) => api().post(`/api/assessments/${id}/${action}`).set(h).send(body);
const familyResults = (h, studentId) => api().get(`/api/assessments/results/student/${studentId}`).set(h);

describe("results stay private until approved", () => {
  it("hides open marks from students and parents everywhere", async () => {
    const a = await newAssessment();
    expect(a.status).toBe("open");
    await enter(a._id, ctx.teacher.h);

    expect((await familyResults(ctx.student.h, ctx.kids[0].doc._id)).body.data.items).toHaveLength(0);
    expect((await familyResults(ctx.parent.h, ctx.kids[0].doc._id)).body.data.items).toHaveLength(0);
    expect((await api().get("/api/assessments/results/me").set(ctx.student.h)).body.data.items).toHaveLength(0);
    expect((await api().get(`/api/assessments?studentId=${ctx.kids[0].doc._id}`).set(ctx.parent.h)).body.data.items).toHaveLength(0);
    expect((await api().get(`/api/assessments/${a._id}?studentId=${ctx.kids[0].doc._id}`).set(ctx.parent.h)).status).toBe(404);
    // staff see their own work
    expect((await familyResults(ctx.admin.h, ctx.kids[0].doc._id)).body.data.items).toHaveLength(1);
  });

  it("shows them once published, and hides them again if unpublished", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h);
    expect((await act(a._id, "publish", ctx.admin.h)).status).toBe(200);
    const seen = await familyResults(ctx.parent.h, ctx.kids[0].doc._id);
    expect(seen.body.data.items).toHaveLength(1);
    expect(seen.body.data.items[0]).toMatchObject({ score: 80, percentage: 80 });

    await act(a._id, "unpublish", ctx.admin.h, { note: "Wrong paper marked" });
    expect((await familyResults(ctx.parent.h, ctx.kids[0].doc._id)).body.data.items).toHaveLength(0);
  });
});

describe("the moderation workflow", () => {
  it("won't submit an empty assessment; submitting locks it for the teacher", async () => {
    const a = await newAssessment();
    expect((await act(a._id, "submit", ctx.teacher.h)).status).toBe(400);
    await enter(a._id, ctx.teacher.h);
    expect((await act(a._id, "submit", ctx.teacher.h)).body.data.assessment.status).toBe("submitted");

    const locked = await enter(a._id, ctx.teacher.h, [90]);
    expect(locked.status).toBe(409);
    expect(locked.body.message).toMatch(/locked until leadership returns it/);
    expect((await api().patch(`/api/assessments/${a._id}`).set(ctx.teacher.h).send({ name: "Renamed" })).status).toBe(409);
    expect((await enter(a._id, ctx.admin.h, [90])).status).toBe(200); // moderators may correct marks
  });

  it("lets leadership return it with a reason the teacher can see", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h);
    await act(a._id, "submit", ctx.teacher.h);
    expect((await act(a._id, "return", ctx.admin.h, { note: "" })).status).toBe(400); // a reason is required
    const back = await act(a._id, "return", ctx.admin.h, { note: "Zainab's paper is missing" });
    expect(back.body.data.assessment).toMatchObject({ status: "open", moderationNote: "Zainab's paper is missing" });
    const sheet = await api().get(`/api/assessments/${a._id}/results`).set(ctx.teacher.h);
    expect(sheet.body.data).toMatchObject({ status: "open", moderationNote: "Zainab's paper is missing" });
    expect((await enter(a._id, ctx.teacher.h, [85])).status).toBe(200);
  });

  it("warns about missing marks before publishing, unless told to go ahead", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h, [80]); // 1 of 3 students
    const blocked = await act(a._id, "publish", ctx.admin.h);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/2 students have no mark yet/);
    expect((await act(a._id, "publish", ctx.admin.h, { allowMissing: true })).body.data.assessment.status).toBe("published");
  });

  it("refuses to publish nothing", async () => {
    const a = await newAssessment();
    expect((await act(a._id, "publish", ctx.admin.h, { allowMissing: true })).status).toBe(400);
  });

  it("locks published results for everyone until unpublished", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h);
    await act(a._id, "publish", ctx.admin.h);
    for (const h of [ctx.teacher.h, ctx.admin.h]) expect((await enter(a._id, h, [10])).status).toBe(409);
    await act(a._id, "unpublish", ctx.admin.h);
    expect((await enter(a._id, ctx.teacher.h, [10])).status).toBe(200);
  });

  it("reserves approval for leadership", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h);
    await act(a._id, "submit", ctx.teacher.h);
    for (const action of ["publish", "return", "unpublish"]) {
      expect((await act(a._id, action, ctx.teacher.h, { note: "xxx" })).status, action).toBe(403);
      expect((await act(a._id, action, ctx.parent.h, { note: "xxx" })).status, action).toBe(403);
    }
  });

  it("reports completeness in the moderation queue", async () => {
    const a = await newAssessment();
    await enter(a._id, ctx.teacher.h, [80, 70]);
    await act(a._id, "submit", ctx.teacher.h);
    const queue = await api().get("/api/assessments?status=submitted").set(ctx.admin.h);
    expect(queue.body.data.items).toHaveLength(1);
    expect(queue.body.data.items[0]).toMatchObject({ resultsEntered: 2, classSize: 3, status: "submitted" });
  });
});

describe("upgrading an existing database", () => {
  it("keeps results that families could already see by marking old assessments published", async () => {
    // An assessment written before the status field existed.
    const raw = await Assessment.collection.insertOne({
      class: ctx.klass._id, subject: ctx.maths._id, teacher: ctx.staff._id, createdBy: ctx.teacher.user._id,
      academicYearId: ctx.year._id, academicYearLabel: ctx.year.label, termId: ctx.term._id, termLabel: "Term 1",
      name: "Legacy test", type: "test", maxScore: 100, weight: 100, date: new Date(),
    });
    await runMigrations();
    expect((await Assessment.findById(raw.insertedId)).status).toBe("published");
    await runMigrations(); // idempotent
    expect((await Assessment.findById(raw.insertedId)).status).toBe("published");
  });
});

describe("report cards use approved results only", () => {
  const card = (h, id = ctx.kids[0].doc._id) =>
    api().get(`/api/report-cards/${id}?academicYearId=${ctx.year._id}&termId=${ctx.term._id}`).set(h);
  const publishCard = () =>
    api().patch(`/api/report-cards/${ctx.kids[0].doc._id}/publish`).set(ctx.teacher.h).send({ academicYearId: String(ctx.year._id), termId: String(ctx.term._id), published: true });

  it("ignores unmoderated marks, tells staff how many are pending, and ranks the class", async () => {
    const approved = await newAssessment({ name: "Exam" });
    await enter(approved._id, ctx.teacher.h, [80, 60, 40]);
    await act(approved._id, "publish", ctx.admin.h);
    const pending = await newAssessment({ name: "Quiz" });
    await enter(pending._id, ctx.teacher.h, [10, 90, 90]); // would change the ranking if it leaked

    const staff = await card(ctx.teacher.h);
    expect(staff.body.data.subjects[0].assessments.map((x) => x.name)).toEqual(["Exam"]);
    expect(staff.body.data.overallAverage).toBe(80);
    expect(staff.body.data).toMatchObject({ position: 1, classSize: 3, pendingAssessments: 1 });

    await publishCard();
    const family = await card(ctx.parent.h);
    expect(family.body.data.overallAverage).toBe(80);
    expect(family.body.data.pendingAssessments).toBeUndefined();
    expect(JSON.stringify(family.body.data)).not.toContain("Quiz");
  });
});

describe("PDF report cards and transcripts", () => {
  const q = () => `academicYearId=${ctx.year._id}&termId=${ctx.term._id}`;
  const pdf = (h, id = ctx.kids[0].doc._id) => api().get(`/api/report-cards/${id}/pdf?${q()}`).set(h).buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => cb(null, Buffer.concat(chunks)));
  });

  async function approvedWithCard() {
    const a = await newAssessment({ name: "Exam" });
    await enter(a._id, ctx.teacher.h);
    await act(a._id, "publish", ctx.admin.h);
  }
  const publish = (published) =>
    api().patch(`/api/report-cards/${ctx.kids[0].doc._id}/publish`).set(ctx.teacher.h).send({ academicYearId: String(ctx.year._id), termId: String(ctx.term._id), published });

  it("renders a real PDF, including names with Yoruba diacritics", async () => {
    await approvedWithCard();
    await publish(true);
    const res = await pdf(ctx.parent.h);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toMatch(/Report-card_STU-1_Term-1_2026-2027\.pdf/);
    expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect(res.body.length).toBeGreaterThan(3000);
  });

  it("keeps unpublished cards private to the class teacher and leadership", async () => {
    await approvedWithCard();
    expect((await pdf(ctx.parent.h)).status).toBe(403);
    expect((await pdf(ctx.student.h)).status).toBe(403);
    expect((await pdf(ctx.teacher.h)).status).toBe(200); // a draft preview
    expect((await pdf(ctx.admin.h)).status).toBe(200);
  });

  it("refuses another family's child", async () => {
    await approvedWithCard();
    await publish(true);
    const stranger = await as(ROLES.PARENT);
    expect((await pdf(stranger.h)).status).toBe(403);
  });

  it("issues a transcript of published terms only", async () => {
    await approvedWithCard();
    const none = await api().get(`/api/report-cards/${ctx.kids[0].doc._id}/transcript`).set(ctx.parent.h);
    expect(none.status).toBe(200); // valid, empty transcript
    await publish(true);
    const res = await api().get(`/api/report-cards/${ctx.kids[0].doc._id}/transcript`).set(ctx.parent.h).buffer(true).parse((r, cb) => {
      const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => cb(null, Buffer.concat(c)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/Transcript_STU-1\.pdf/);
    expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await ReportCard.countDocuments({ published: true })).toBe(1);
  });

  it("requires sign-in", async () => {
    expect((await api().get(`/api/report-cards/${new mongoose.Types.ObjectId()}/pdf?${q()}`)).status).toBe(401);
  });
});
