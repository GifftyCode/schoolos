import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Quiz from "../models/Quiz.js";
import QuizAttempt from "../models/QuizAttempt.js";
import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { normalise, markAnswer, shuffled } from "../services/quizzes.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };

const QUESTIONS = [
  { type: "single", text: "Capital of Nigeria?", options: ["Lagos", "Abuja", "Kano"], correctIndexes: [1], points: 2 },
  { type: "multiple", text: "Which are prime?", options: ["2", "4", "5", "9"], correctIndexes: [0, 2], points: 3 },
  { type: "true_false", text: "The sun is a star.", correctIndexes: [0], points: 1 },
  { type: "short", text: "Largest ocean?", accepted: ["Pacific", "the Pacific Ocean"], points: 4 },
];
const make = (over = {}) => api().post("/api/quizzes").set(ctx.teacher.h).send({ classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), title: "Week 3 quiz", questions: QUESTIONS, ...over });
const published = async (over) => { const r = await make(over); expect(r.status).toBe(201); const id = r.body.data.id; expect((await api().post(`/api/quizzes/${id}/publish`).set(ctx.teacher.h)).status).toBe(200); return id; };
const start = async (u, id) => (await api().post(`/api/quizzes/${id}/start`).set(u.h)).body.data?.attemptId;
const paper = async (u, attemptId) => (await api().get(`/api/quizzes/attempts/${attemptId}`).set(u.h)).body.data;
const optionId = (qs, text, optText) => qs.find((q) => q.text === text).options.find((o) => o.text === optText).id;
const qid = (qs, text) => qs.find((q) => q.text === text).id;
const perfect = (qs) => [
  { questionId: qid(qs, "Capital of Nigeria?"), selected: [optionId(qs, "Capital of Nigeria?", "Abuja")] },
  { questionId: qid(qs, "Which are prime?"), selected: [optionId(qs, "Which are prime?", "2"), optionId(qs, "Which are prime?", "5")] },
  { questionId: qid(qs, "The sun is a star."), selected: [optionId(qs, "The sun is a star.", "True")] },
  { questionId: qid(qs, "Largest ocean?"), text: "  the pacific OCEAN " },
];
const submit = (u, attemptId, answers) => api().post(`/api/quizzes/attempts/${attemptId}/submit`).set(u.h).send({ answers });

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) }] });
  await settings.save();
  const year = settings.academicYears[0];
  const teacher = await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Maths" });
  const other = await as(ROLES.TEACHER, { firstName: "Chika", lastName: "English" });
  const sT = await Staff.create({ user: teacher.user._id, staffId: "STF-1" });
  const sO = await Staff.create({ user: other.user._id, staffId: "STF-2" });
  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const english = await Subject.create({ name: "English", code: "ENG" });
  const klass = await Class.create({ name: "Year 7", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sT._id, subjects: [{ subject: maths._id, teacher: sT._id }, { subject: english._id, teacher: sO._id }] });
  const otherClass = await Class.create({ name: "Year 8", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sO._id });
  const mum = await as(ROLES.PARENT);
  const dad = await as(ROLES.PARENT);
  const kid = async (n, c, guardians = []) => {
    const user = await createUser(ROLES.STUDENT, { firstName: n === 1 ? "Ada" : n === 2 ? "Tunde" : "Zain", email: `k${n}@students.school.local` });
    const doc = await Student.create({ user: user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", class: c._id, yearGroup: c.name, guardians: guardians.map((g) => ({ parent: g.user._id })) });
    return { user, doc, h: bearer((await loginAs(user)).token) };
  };
  const ada = await kid(1, klass, [mum]);
  const tunde = await kid(2, klass, [dad]);
  const zain = await kid(3, otherClass, [dad]);
  const admin = await as(ROLES.ADMIN);
  ctx = { teacher, other, maths, english, klass, mum, ada, tunde, zain, admin, year };
});

describe("marking rules", () => {
  it("compares short answers ignoring case, accents and spaces", () => {
    expect(normalise("  Côte   d'Ivoire ")).toBe("cote d'ivoire");
    const q = { type: "short", points: 4, accepted: ["Pacific"], correct: [] };
    expect(markAnswer(q, { text: " PACIFIC " })).toBe(4);
    expect(markAnswer(q, { text: "Atlantic" })).toBe(0);
    expect(markAnswer(q, { text: "  " })).toBe(0);
    expect(markAnswer(q, undefined)).toBe(0);
  });
  it("multiple choice needs exactly the right set", () => {
    const q = { type: "multiple", points: 3, correct: ["a", "b"] };
    expect(markAnswer(q, { selected: ["b", "a"] })).toBe(3);
    expect(markAnswer(q, { selected: ["a"] })).toBe(0);
    expect(markAnswer(q, { selected: ["a", "b", "c"] })).toBe(0);
  });
  it("shuffles the same way for the same seed", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(shuffled(items, 42)).toEqual(shuffled(items, 42));
    expect(shuffled(items, 42).sort()).toEqual(items);
  });
});

describe("making a quiz", () => {
  it("a subject teacher creates one, and bad questions are explained", async () => {
    const ok = await make();
    expect(ok.status).toBe(201);
    const full = await api().get(`/api/quizzes/${ok.body.data.id}`).set(ctx.teacher.h);
    expect(full.body.data.quiz.maxScore).toBe(10);
    expect(full.body.data.quiz.questions[0].options.find((o) => o.correct).text).toBe("Abuja");
    const noRight = await make({ questions: [{ type: "single", text: "Q", options: ["a", "b"], correctIndexes: [] }] });
    expect(noRight.status).toBe(400);
    expect(noRight.body.message).toMatch(/choose the right answer/);
    expect((await make({ questions: [{ type: "short", text: "Q", accepted: [] }] })).status).toBe(400);
    expect((await make({ questions: [{ type: "single", text: "Q", options: ["a", "A"], correctIndexes: [0] }] })).status).toBe(400);
    expect((await make({ opensAt: "2026-12-02T10:00:00Z", closesAt: "2026-12-01T10:00:00Z" })).status).toBe(400);
  });
  it("a teacher of another subject can't make or change quizzes for this one; leaders can", async () => {
    const asOther = await api().post("/api/quizzes").set(ctx.other.h).send({ classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), title: "Sneaky", questions: [] });
    expect(asOther.status).toBe(403);
    const id = (await make()).body.data.id;
    expect((await api().put(`/api/quizzes/${id}`).set(ctx.other.h).send({ title: "Hacked title" })).status).toBe(403);
    expect((await api().get(`/api/quizzes/${id}`).set(ctx.other.h)).status).toBe(403);
    expect((await api().put(`/api/quizzes/${id}`).set(ctx.admin.h).send({ title: "Renamed" })).status).toBe(200);
    expect((await api().get("/api/quizzes").set(ctx.other.h)).body.data.quizzes).toHaveLength(0);
    expect((await api().get("/api/quizzes").set(ctx.admin.h)).body.data.quizzes).toHaveLength(1);
  });
  it("can't publish without questions, and publishing tells the class and families", async () => {
    const empty = (await make({ questions: [] })).body.data.id;
    expect((await api().post(`/api/quizzes/${empty}/publish`).set(ctx.teacher.h)).status).toBe(400);
    await published();
    expect(await Notification.countDocuments({ user: ctx.ada.user._id, category: "assignments" })).toBe(1);
    expect(await Notification.countDocuments({ user: ctx.mum.user._id, category: "assignments" })).toBe(1);
    expect(await Notification.countDocuments({ user: ctx.zain.user._id })).toBe(0);
  });
});

describe("taking a quiz", () => {
  it("students only see published quizzes for their own class", async () => {
    await make();
    expect((await api().get("/api/quizzes/mine").set(ctx.ada.h)).body.data.quizzes).toHaveLength(0); // still a draft
    const id = await published();
    const mine = (await api().get("/api/quizzes/mine").set(ctx.ada.h)).body.data.quizzes;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ title: "Week 3 quiz", state: "open", canStart: true, questionCount: 4, maxScore: 10 });
    expect((await api().get("/api/quizzes/mine").set(ctx.zain.h)).body.data.quizzes).toHaveLength(0);
    expect((await api().post(`/api/quizzes/${id}/start`).set(ctx.zain.h)).status).toBe(404);
  });
  it("the paper never contains the right answers", async () => {
    const id = await published();
    const p = await paper(ctx.ada, await start(ctx.ada, id));
    expect(JSON.stringify(p)).not.toMatch(/correct|accepted|Pacific/);
    expect(p.questions).toHaveLength(4);
    expect(p.questions[0].options[0]).toEqual({ id: expect.any(String), text: expect.any(String) });
  });
  it("marks automatically: a perfect paper scores full marks, a partly right one partial", async () => {
    const id = await published();
    const a1 = await start(ctx.ada, id);
    const qs = (await paper(ctx.ada, a1)).questions;
    const res = await submit(ctx.ada, a1, perfect(qs));
    expect(res.body.data.result).toMatchObject({ released: true, score: 10, maxScore: 10, percentage: 100 });
    expect(res.body.data.result.review).toBeUndefined(); // default: score only

    const a2 = await start(ctx.tunde, id);
    const q2 = (await paper(ctx.tunde, a2)).questions;
    const answers = perfect(q2);
    answers[1].selected = [answers[1].selected[0]]; // only one of the two primes
    answers[3].text = "Atlantic";
    const part = await submit(ctx.tunde, a2, answers);
    expect(part.body.data.result.score).toBe(3); // 2 + 0 + 1 + 0
  });
  it("shows the right answers afterwards only when the quiz says so", async () => {
    const id = await published({ showResults: "full" });
    const a = await start(ctx.ada, id);
    const qs = (await paper(ctx.ada, a)).questions;
    const res = await submit(ctx.ada, a, perfect(qs));
    const review = res.body.data.result.review;
    expect(review).toHaveLength(4);
    expect(review[0].options.find((o) => o.correct).text).toBe("Abuja");
    const hidden = await published({ showResults: "none", title: "Secret" });
    const h = await start(ctx.ada, hidden);
    const out = await submit(ctx.ada, h, []);
    expect(out.body.data.result).toEqual(expect.objectContaining({ released: false }));
    expect(out.body.data.result.score).toBeUndefined();
  });
  it("autosave keeps answers across a reload and resuming gives the same attempt", async () => {
    const id = await published();
    const a = await start(ctx.ada, id);
    const qs = (await paper(ctx.ada, a)).questions;
    const save = await api().put(`/api/quizzes/attempts/${a}/answers`).set(ctx.ada.h).send({ answers: [perfect(qs)[0], { questionId: "507f1f77bcf86cd799439011", selected: ["x"] }] });
    expect(save.status).toBe(200);
    expect((await start(ctx.ada, id))).toBe(a);
    const again = await paper(ctx.ada, a);
    expect(again.answers).toHaveLength(1); // the junk answer was dropped
    expect(again.answers[0].selected).toEqual(perfect(qs)[0].selected);
  });
  it("limits attempts, and a submitted attempt can't be changed", async () => {
    const id = await published({ maxAttempts: 2 });
    for (let i = 0; i < 2; i++) { const a = await start(ctx.ada, id); expect((await submit(ctx.ada, a, [])).status).toBe(200); }
    const third = await api().post(`/api/quizzes/${id}/start`).set(ctx.ada.h);
    expect(third.status).toBe(400);
    expect(third.body.message).toMatch(/all your attempts/);
    const a1 = (await QuizAttempt.findOne({ number: 1 }))._id;
    expect((await api().put(`/api/quizzes/attempts/${a1}/answers`).set(ctx.ada.h).send({ answers: [] })).status).toBe(409);
  });
  it("someone else's attempt can't be read or changed", async () => {
    const id = await published();
    const a = await start(ctx.ada, id);
    expect((await api().get(`/api/quizzes/attempts/${a}`).set(ctx.tunde.h)).status).toBe(404);
    expect((await submit(ctx.tunde, a, [])).status).toBe(404);
  });
  it("a double tap on Start gives one attempt", async () => {
    const id = await published();
    const [r1, r2] = await Promise.all([api().post(`/api/quizzes/${id}/start`).set(ctx.ada.h), api().post(`/api/quizzes/${id}/start`).set(ctx.ada.h)]);
    expect(r1.body.data.attemptId).toBe(r2.body.data.attemptId);
    expect(await QuizAttempt.countDocuments()).toBe(1);
  });
});

describe("time", () => {
  it("a timed quiz gets a deadline, and answers after it are ignored: what was saved is marked", async () => {
    const id = await published({ timeLimitMinutes: 20 });
    const a = await start(ctx.ada, id);
    const p = await paper(ctx.ada, a);
    expect(new Date(p.attempt.deadline).getTime() - Date.now()).toBeGreaterThan(19 * 60_000);
    await api().put(`/api/quizzes/attempts/${a}/answers`).set(ctx.ada.h).send({ answers: [perfect(p.questions)[0]] });
    await QuizAttempt.updateOne({ _id: a }, { $set: { deadline: new Date(Date.now() - 60_000) } }); // time ran out a minute ago
    const late = await submit(ctx.ada, a, perfect(p.questions)); // trying to sneak in the full paper
    expect(late.body.data.result).toMatchObject({ score: 2, timedOut: true });
  });
  it("saving after time is up submits what was saved and refuses", async () => {
    const id = await published({ timeLimitMinutes: 5 });
    const a = await start(ctx.ada, id);
    await QuizAttempt.updateOne({ _id: a }, { $set: { deadline: new Date(Date.now() - 60_000) } });
    expect((await api().put(`/api/quizzes/attempts/${a}/answers`).set(ctx.ada.h).send({ answers: [] })).status).toBe(409);
    expect((await QuizAttempt.findById(a)).status).toBe("submitted");
  });
  it("a quiz that hasn't opened or has closed can't be started", async () => {
    const future = new Date(Date.now() + 864e5).toISOString();
    const soon = await published({ opensAt: future, closesAt: new Date(Date.now() + 2 * 864e5).toISOString(), title: "Later" });
    expect((await api().post(`/api/quizzes/${soon}/start`).set(ctx.ada.h)).body.message).toMatch(/hasn't opened/);
    const mine = (await api().get("/api/quizzes/mine").set(ctx.ada.h)).body.data.quizzes;
    expect(mine.find((q) => q.title === "Later")).toMatchObject({ state: "upcoming", canStart: false });
    const id = await published({ title: "Done" });
    await api().post(`/api/quizzes/${id}/close`).set(ctx.teacher.h);
    expect((await api().post(`/api/quizzes/${id}/start`).set(ctx.ada.h)).body.message).toMatch(/closed/);
  });
  it("closing a quiz submits attempts still in progress", async () => {
    const id = await published();
    const a = await start(ctx.ada, id);
    await api().post(`/api/quizzes/${id}/close`).set(ctx.teacher.h);
    expect((await QuizAttempt.findById(a)).status).toBe("submitted");
  });
});

describe("after students start", () => {
  it("questions are locked, the quiz can't be deleted, but settings can change", async () => {
    const id = await published();
    await start(ctx.ada, id);
    expect((await api().put(`/api/quizzes/${id}`).set(ctx.teacher.h).send({ questions: QUESTIONS })).status).toBe(409);
    expect((await api().delete(`/api/quizzes/${id}`).set(ctx.teacher.h)).status).toBe(409);
    expect((await api().put(`/api/quizzes/${id}`).set(ctx.teacher.h).send({ showResults: "full" })).status).toBe(200);
    const draft = (await make({ title: "Unused" })).body.data.id;
    expect((await api().delete(`/api/quizzes/${draft}`).set(ctx.teacher.h)).status).toBe(200);
  });
});

describe("the teacher's results", () => {
  it("lists every student including those who haven't started, with class figures", async () => {
    const id = await published();
    const a = await start(ctx.ada, id);
    await submit(ctx.ada, a, perfect((await paper(ctx.ada, a)).questions));
    await start(ctx.tunde, id);
    const res = await api().get(`/api/quizzes/${id}/results`).set(ctx.teacher.h);
    expect(res.body.data.rows).toHaveLength(2);
    expect(res.body.data.rows.find((r) => r.student.name.startsWith("Ada"))).toMatchObject({ best: 10, attempts: 1, inProgress: false });
    expect(res.body.data.rows.find((r) => r.student.name.startsWith("Tunde"))).toMatchObject({ best: null, inProgress: true });
    expect(res.body.data.summary).toMatchObject({ students: 2, taken: 1, average: 10 });
    expect((await api().get(`/api/quizzes/${id}/results`).set(ctx.other.h)).status).toBe(403);
    expect((await api().get(`/api/quizzes/${id}/results`).set(ctx.ada.h)).status).toBe(403);
  });
  it("shows the paper with right answers, and a teacher can change a mark", async () => {
    const id = await published();
    const a = await start(ctx.ada, id);
    const qs = (await paper(ctx.ada, a)).questions;
    const answers = perfect(qs);
    answers[3].text = "Pacifc"; // a typo the teacher might forgive
    await submit(ctx.ada, a, answers);
    const rev = await api().get(`/api/quizzes/attempts/${a}/review`).set(ctx.teacher.h);
    expect(rev.body.data.attempt.score).toBe(6);
    const short = rev.body.data.review.find((q) => q.type === "short");
    expect(short.accepted).toContain("Pacific");
    expect(short.yourAnswer).toBe("Pacifc");
    const fix = await api().patch(`/api/quizzes/attempts/${a}/awards`).set(ctx.teacher.h).send({ awards: { [short.id]: 4 } });
    expect(fix.body.data.score).toBe(10);
    expect((await api().patch(`/api/quizzes/attempts/${a}/awards`).set(ctx.teacher.h).send({ awards: { [short.id]: 9 } })).status).toBe(400);
    expect((await api().patch(`/api/quizzes/attempts/${a}/awards`).set(ctx.other.h).send({ awards: { [short.id]: 1 } })).status).toBe(403);
    expect((await api().get(`/api/quizzes/attempts/${a}/review`).set(ctx.ada.h)).status).toBe(403); // a student can't use the teacher's review
  });
});

describe("the gradebook", () => {
  it("sends best scores once the quiz is closed, and only once", async () => {
    const id = await published({ maxAttempts: 2 });
    const a1 = await start(ctx.ada, id);
    const qs = (await paper(ctx.ada, a1)).questions;
    await submit(ctx.ada, a1, []); // 0
    const a2 = await start(ctx.ada, id);
    await submit(ctx.ada, a2, perfect((await paper(ctx.ada, a2)).questions)); // 10
    const termId = String(ctx.year.terms?.[0]?._id ?? (await SchoolSettings.getSettings()).academicYears[0].terms[0]._id);
    expect((await api().post(`/api/quizzes/${id}/gradebook`).set(ctx.teacher.h).send({ termId })).status).toBe(400); // still open
    await api().post(`/api/quizzes/${id}/close`).set(ctx.teacher.h);
    const sent = await api().post(`/api/quizzes/${id}/gradebook`).set(ctx.teacher.h).send({ termId });
    expect(sent.status).toBe(200);
    const assessment = await Assessment.findById(sent.body.data.assessmentId);
    expect(assessment).toMatchObject({ type: "quiz", maxScore: 10, status: "open", name: "Week 3 quiz" });
    const result = await Result.findOne({ assessment: assessment._id });
    expect(result.score).toBe(10);
    expect((await api().post(`/api/quizzes/${id}/gradebook`).set(ctx.teacher.h).send({ termId })).status).toBe(409);
    void qs;
  });
});

describe("what parents see", () => {
  it("a parent sees their child's marks, not the paper; strangers see nothing", async () => {
    const id = await published({ showResults: "full" });
    const a = await start(ctx.ada, id);
    await submit(ctx.ada, a, perfect((await paper(ctx.ada, a)).questions));
    const res = await api().get(`/api/quizzes/child/${ctx.ada.doc._id}`).set(ctx.mum.h);
    expect(res.status).toBe(200);
    expect(res.body.data.items[0].result).toMatchObject({ score: 10, maxScore: 10 });
    expect(res.body.data.items[0].result.review).toBeUndefined();
    expect((await api().get(`/api/quizzes/child/${ctx.tunde.doc._id}`).set(ctx.mum.h)).status).toBe(403);
  });
});
