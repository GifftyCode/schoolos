import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Attendance from "../models/Attendance.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { clearAnalyticsCache } from "../services/analytics.js";
import { schoolToday } from "../utils/schoolDate.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role) => { const user = await createUser(role); return { user, h: bearer((await loginAs(user)).token) }; };
const get = (u, q = "") => api().get(`/api/analytics${q}`).set(u.h);
const DAY = 86_400_000;

beforeEach(async () => {
  clearAnalyticsCache();
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 30 * DAY), endDate: new Date(Date.now() + 200 * DAY), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 30 * DAY), endDate: new Date(Date.now() + 90 * DAY) }] });
  await settings.save();
  const year = settings.academicYears[0], term = year.terms[0];
  ctx = { admin: await as(ROLES.ADMIN), principal: await as(ROLES.PRINCIPAL), accountant: await as(ROLES.ACCOUNTANT), teacher: await as(ROLES.TEACHER), parent: await as(ROLES.PARENT), year, term };

  const mk = async (n, gender, yearGroup, extra = {}) => {
    const u = await createUser(ROLES.STUDENT);
    return Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender, yearGroup, guardians: [{ parent: ctx.parent.user._id }], ...extra });
  };
  const ada = await mk(1, "female", "Year 7", { boardingStatus: "boarding" });
  const bola = await mk(2, "female", "Year 7");
  const chi = await mk(3, "male", "Year 8");
  await mk(4, "male", "Year 8", { status: "withdrawn" }); // not counted
  const staffUser = await createUser(ROLES.TEACHER);
  const staff = await Staff.create({ user: staffUser._id, staffId: "STF-1" });
  const math = await Subject.create({ name: "Mathematics", code: "MTH" });
  const eng = await Subject.create({ name: "English", code: "ENG" });
  const y7 = await Class.create({ name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: "2026/2027" });
  const y8 = await Class.create({ name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: "2026/2027" });
  ctx.kids = { ada, bola, chi };

  const today = schoolToday();
  const mark = (s, c, daysAgo, status) => Attendance.create({ student: s._id, class: c._id, date: new Date(today.getTime() - daysAgo * DAY), status, markedBy: ctx.admin.user._id });
  await mark(ada, y7, 0, "present"); await mark(bola, y7, 0, "absent"); await mark(chi, y8, 0, "late");
  await mark(ada, y7, 1, "present"); await mark(bola, y7, 1, "present"); await mark(chi, y8, 1, "present");
  await mark(ada, y7, 60, "absent"); // outside a 30-day window

  const test = (subject, cls, status = "published") => Assessment.create({ class: cls._id, subject: subject._id, teacher: staff._id, createdBy: ctx.admin.user._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: term._id, termLabel: "Term 1", name: "Test", maxScore: 50, status });
  const m = await test(math, y7), e = await test(eng, y7), draft = await test(math, y7, "open");
  const score = (a, s, v) => Result.create({ assessment: a._id, student: s._id, score: v });
  await score(m, ada, 40); await score(m, bola, 20); // 80%, 40%
  await score(e, ada, 45); await score(e, bola, 35); // 90%, 70%
  await score(draft, ada, 1); // unpublished: ignored

  const inv = (n, s, total, paid, status, due) => Invoice.create({ invoiceNumber: `INV-${n}`, student: s._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: term._id, termLabel: "Term 1", items: [{ name: "Tuition", amount: total }], totalAmount: total, amountPaid: paid, status, dueDate: new Date(Date.now() + due * DAY) });
  const i1 = await inv(1, ada, 100000, 100000, "paid", 10);
  await inv(2, bola, 100000, 25000, "partially_paid", -5); // overdue, 75k owed
  await inv(3, chi, 100000, 0, "cancelled", 10); // ignored
  await Payment.create({ receiptNumber: "R1", invoice: i1._id, student: ada._id, amount: 100000, refundedAmount: 10000, recordedBy: ctx.admin.user._id });
});

describe("access", () => {
  it("leaders see everything, the accountant only the money, others nothing", async () => {
    const lead = (await get(ctx.principal)).body.data;
    expect(Object.keys(lead)).toEqual(expect.arrayContaining(["enrolment", "attendance", "results", "fees", "staff"]));
    const acc = (await get(ctx.accountant)).body.data;
    expect(acc.fees).toBeTruthy();
    expect(acc.enrolment).toBeUndefined();
    expect(acc.attendance).toBeUndefined();
    expect((await get(ctx.teacher)).status).toBe(403);
    expect((await get(ctx.parent)).status).toBe(403);
    expect((await api().get("/api/analytics")).status).toBe(401);
  });
});

describe("the numbers", () => {
  it("counts only active students and splits them sensibly", async () => {
    const e = (await get(ctx.admin)).body.data.enrolment;
    expect(e.active).toBe(3);
    expect(e.boarders).toBe(1);
    expect(e.boardingShare).toBeCloseTo(33.3, 1);
    expect(e.byYearGroup).toEqual([{ label: "Year 7", count: 2 }, { label: "Year 8", count: 1 }]);
    expect(e.gender).toEqual({ female: 2, male: 1 });
    expect(e.joinedLast90Days).toBe(3);
  });

  it("works out attendance for the chosen window, counting late as attended", async () => {
    const a = (await get(ctx.admin, "?days=30")).body.data.attendance;
    expect(a.marks).toBe(6);
    expect(a.rate).toBeCloseTo(83.3, 1); // 5 of 6
    expect(a.lateRate).toBeCloseTo(16.7, 1);
    expect(a.trend).toHaveLength(2);
    expect(a.lowestClasses[0]).toEqual({ label: "Year 7 Gold", count: 75 });
    const wide = (await get(ctx.admin, "?days=90")).body.data.attendance;
    expect(wide.marks).toBe(7);
  });

  it("ignores unknown windows rather than failing", async () => {
    expect((await get(ctx.admin, "?days=7")).body.data.range).toBe(30);
    expect((await get(ctx.admin, "?days=abc")).body.data.range).toBe(30);
  });

  it("averages published results by subject, best first", async () => {
    const r = (await get(ctx.admin)).body.data.results;
    expect(r.term).toBe("Term 1");
    expect(r.assessed).toBe(4);
    expect(r.subjects).toEqual([{ label: "English", count: 80 }, { label: "Mathematics", count: 60 }]);
    expect(r.average).toBe(70);
    expect(r.passRate).toBe(75);
  });

  it("works out fee collection, overdue, arrears by year group and net monthly revenue", async () => {
    const f = (await get(ctx.accountant)).body.data.fees;
    expect(f).toMatchObject({ term: "Term 1", billed: 200000, collected: 125000, outstanding: 75000, collectionRate: 62.5 });
    expect(f.overdue).toEqual({ count: 1, amount: 75000 });
    expect(f.owedByYearGroup).toEqual([{ label: "Year 7", count: 75000 }]);
    expect(f.monthly).toHaveLength(1);
    expect(f.monthly[0].total).toBe(90000); // refunds come off
  });

  it("copes with an empty school", async () => {
    await Promise.all([Student.deleteMany({}), Attendance.deleteMany({}), Result.deleteMany({}), Invoice.deleteMany({}), Payment.deleteMany({})]);
    clearAnalyticsCache();
    const d = (await get(ctx.admin)).body.data;
    expect(d.enrolment.active).toBe(0);
    expect(d.attendance.rate).toBeNull();
    expect(d.results.average).toBeNull();
    expect(d.fees.collectionRate).toBeNull();
  });

  it("keeps a short cache so refreshes don't hammer the database", async () => {
    const first = (await get(ctx.admin)).body.data;
    await Student.deleteMany({});
    const second = (await get(ctx.admin)).body.data;
    expect(second.generatedAt).toBe(first.generatedAt);
    expect(second.enrolment.active).toBe(3);
  });
});
