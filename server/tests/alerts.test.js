import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Attendance from "../models/Attendance.js";
import TimeSlot from "../models/TimeSlot.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Invoice from "../models/Invoice.js";
import Application from "../models/Application.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import mongoose from "mongoose";
import { runFeeReminders } from "../services/scheduler.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
let ctx;

const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const inbox = (user, category) => Notification.find({ user: user._id, ...(category ? { category } : {}) }).sort({ createdAt: 1 });
const emails = (user) => Delivery.find({ user: user._id, channel: "email" });
/** A recent weekday, so lesson attendance (Mon–Fri) is valid whatever day the test runs. */
const lastSchoolDay = () => { let d = schoolToday(); while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() - DAY); return d; };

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

  const ade = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" });
  ade.staff = await Staff.create({ user: ade.user._id, staffId: "STF-1" });
  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const klass = await Class.create({
    name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: ade.staff._id,
    subjects: [{ subject: maths._id, teacher: ade.staff._id }],
  });

  const mother = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", email: "ngozi@example.com" });
  const father = await as(ROLES.PARENT, { firstName: "Emeka", lastName: "Eze", email: "emeka@example.com" });
  const other = await as(ROLES.PARENT, { email: "other@example.com" });
  const mk = async (n, first, last, guardians) => {
    const u = await createUser(ROLES.STUDENT, { firstName: first, lastName: last, email: `s${n}@students.school.local` });
    const doc = await Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", class: klass._id, yearGroup: "Year 7",
      guardians: guardians.map((g) => ({ parent: g.user._id })) });
    return { user: u, doc };
  };
  const ada = await mk(1, "Ada", "Eze", [mother, father]);
  const zainab = await mk(2, "Zainab", "Musa", [other]);
  const admin = await as(ROLES.ADMIN);
  const accountant = await as(ROLES.ACCOUNTANT);
  ctx = { year, term, ade, maths, klass, mother, father, other, ada, zainab, admin, accountant };
});

describe("absence alerts", () => {
  const mark = (entries, h = ctx.ade.h, date = lastSchoolDay()) =>
    api().post("/api/attendance").set(h).send({ classId: String(ctx.klass._id), date: date.toISOString().slice(0, 10), entries });
  const entry = (s, status) => ({ studentId: String(s.doc._id), status });

  it("tells both guardians when their child is marked absent, and nobody else", async () => {
    expect((await mark([entry(ctx.ada, "absent"), entry(ctx.zainab, "present")])).status).toBe(200);
    for (const parent of [ctx.mother, ctx.father]) {
      const [n] = await inbox(parent.user, "attendance");
      expect(n.title).toBe("Ada was marked absent today");
      expect(n.body).toMatch(/Ada Eze was marked absent on \w+day, \d+ \w+\./);
      expect(n.link).toBe("/dashboard/attendance");
      expect(await emails(parent.user)).toHaveLength(1);
    }
    expect(await inbox(ctx.other.user)).toHaveLength(0); // Zainab was present
    expect(await inbox(ctx.ada.user)).toHaveLength(0); // the student isn't alerted about their own absence
  });

  it("doesn't alert for present, late or excused", async () => {
    await mark([entry(ctx.ada, "late"), entry(ctx.zainab, "excused")]);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it("doesn't repeat the alert when the register is saved again", async () => {
    await mark([entry(ctx.ada, "absent")]);
    await mark([entry(ctx.ada, "absent")]);
    await mark([entry(ctx.ada, "absent"), entry(ctx.zainab, "present")]);
    expect(await inbox(ctx.mother.user, "attendance")).toHaveLength(1);
    expect(await Delivery.countDocuments({ user: ctx.mother.user._id })).toBe(1);
  });

  it("doesn't alert again if a mistake is corrected and re-marked the same day", async () => {
    await mark([entry(ctx.ada, "absent")]);
    await mark([entry(ctx.ada, "present")]);
    await mark([entry(ctx.ada, "absent")]);
    expect(await inbox(ctx.mother.user, "attendance")).toHaveLength(1);
  });

  it("alerts again for a different day", async () => {
    const d = lastSchoolDay();
    let prev = new Date(d.getTime() - DAY);
    while ([0, 6].includes(prev.getUTCDay())) prev = new Date(prev.getTime() - DAY);
    await mark([entry(ctx.ada, "absent")], ctx.ade.h, d);
    await mark([entry(ctx.ada, "absent")], ctx.ade.h, prev);
    expect(await inbox(ctx.mother.user, "attendance")).toHaveLength(2);
  });

  it("honours a parent's choice to switch the emails off, but still shows it in the app", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.mother.h).send({ preferences: { attendance: { email: false } } });
    await mark([entry(ctx.ada, "absent")]);
    expect(await inbox(ctx.mother.user, "attendance")).toHaveLength(1);
    expect(await emails(ctx.mother.user)).toHaveLength(0);
    expect(await emails(ctx.father.user)).toHaveLength(1);
  });

  it("a failing notification never fails the register", async () => {
    await mongoose.connection.collection("notifications").dropIndexes().catch(() => {});
    const res = await mark([entry(ctx.ada, "absent")]);
    expect(res.status).toBe(200);
    await Notification.syncIndexes(); // restore for later tests
  });
});

describe("skipped-lesson alerts", () => {
  async function lesson() {
    const day = lastSchoolDay();
    const slot = await TimeSlot.create({ name: "Period 2", startTime: "08:40", endTime: "09:20" });
    await TimetableEntry.create({ academicYearId: ctx.year._id, termId: ctx.term._id, class: ctx.klass._id, subject: ctx.maths._id, slot: slot._id, dayOfWeek: day.getUTCDay() });
    return { day, slot };
  }
  const markLesson = ({ day, slot }, status) => api().post("/api/attendance/subject").set(ctx.ade.h).send({
    classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), slotId: String(slot._id), date: day.toISOString().slice(0, 10),
    entries: [{ studentId: String(ctx.ada.doc._id), status }],
  });

  it("alerts when a child who was in school misses a lesson", async () => {
    const l = await lesson();
    await Attendance.create({ student: ctx.ada.doc._id, class: ctx.klass._id, date: l.day, status: "present", markedBy: ctx.ade.user._id });
    expect((await markLesson(l, "absent")).status).toBe(200);
    const [n] = await inbox(ctx.mother.user, "attendance");
    expect(n.title).toBe("Ada missed Mathematics");
    expect(n.body).toMatch(/was in school on .* but was marked absent from Mathematics \(Period 2, 08:40\)/);
  });

  it("stays quiet when the child was absent from school altogether", async () => {
    const l = await lesson();
    await Attendance.create({ student: ctx.ada.doc._id, class: ctx.klass._id, date: l.day, status: "absent", markedBy: ctx.ade.user._id });
    await markLesson(l, "absent");
    expect(await Notification.countDocuments()).toBe(0);
  });
});

describe("results and report cards", () => {
  async function exam() {
    const { default: Assessment } = await import("../models/Assessment.js");
    const { default: Result } = await import("../models/Result.js");
    const a = await Assessment.create({
      class: ctx.klass._id, subject: ctx.maths._id, teacher: ctx.ade.staff._id, createdBy: ctx.ade.user._id, academicYearId: ctx.year._id,
      academicYearLabel: "2026/2027", termId: ctx.term._id, termLabel: "Term 1", name: "End of term exam", type: "exam", maxScore: 100, weight: 100, status: "submitted",
    });
    for (const s of [ctx.ada, ctx.zainab]) await Result.create({ assessment: a._id, student: s.doc._id, score: 70 });
    return a;
  }

  it("tells the class's students and parents when results are published, once", async () => {
    const a = await exam();
    expect((await api().post(`/api/assessments/${a._id}/publish`).set(ctx.admin.h).send({})).status).toBe(200);
    for (const u of [ctx.mother, ctx.father, ctx.other, ctx.ada, ctx.zainab]) {
      const [n] = await inbox(u.user, "results");
      expect(n.title).toBe("New results: Mathematics");
    }
    expect(await inbox(ctx.admin.user)).toHaveLength(0);
    expect(await inbox(ctx.ade.user)).toHaveLength(0);
    // students' generated school addresses have no mailbox, so they get the in-app one only
    expect(await emails(ctx.ada.user)).toHaveLength(0);
    expect(await emails(ctx.mother.user)).toHaveLength(1);

    await api().post(`/api/assessments/${a._id}/unpublish`).set(ctx.admin.h).send({});
    await api().post(`/api/assessments/${a._id}/publish`).set(ctx.admin.h).send({});
    expect(await inbox(ctx.mother.user, "results")).toHaveLength(1); // re-publishing doesn't re-send
  });

  it("tells a family when the report card is published, and not when it is withdrawn", async () => {
    const url = `/api/report-cards/${ctx.ada.doc._id}/publish`;
    const body = (published) => ({ academicYearId: String(ctx.year._id), termId: String(ctx.term._id), published });
    await api().patch(url).set(ctx.ade.h).send(body(true));
    const [n] = await inbox(ctx.mother.user, "results");
    expect(n.title).toBe("Ada's report card is ready");
    expect(n.body).toMatch(/Term 1 report card \(2026\/2027\)/);
    expect(await inbox(ctx.ada.user, "results")).toHaveLength(1);
    expect(await inbox(ctx.other.user, "results")).toHaveLength(0);
    await api().patch(url).set(ctx.ade.h).send(body(false));
    expect(await inbox(ctx.mother.user, "results")).toHaveLength(1);
  });
});

describe("fees", () => {
  const invoiceBody = (over = {}) => ({
    studentId: String(ctx.ada.doc._id), academicYearId: String(ctx.year._id), termId: String(ctx.term._id),
    items: [{ name: "Tuition", category: "tuition", amount: 450000 }], dueDate: new Date(Date.now() + 14 * DAY).toISOString(), ...over,
  });

  it("tells guardians about a new invoice and about each payment, in naira", async () => {
    const made = await api().post("/api/finance/invoices").set(ctx.accountant.h).send(invoiceBody());
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const [inv] = await inbox(ctx.mother.user, "fees");
    expect(inv.title).toMatch(/^New invoice INV-/);
    expect(inv.body).toMatch(/₦450,000 for Ada's Term 1 fees is due on/);
    expect(await inbox(ctx.other.user)).toHaveLength(0);
    expect(await inbox(ctx.ada.user)).toHaveLength(0); // the bill goes to the parent, not the child

    const id = made.body.data.invoice._id;
    await api().post(`/api/finance/invoices/${id}/payments`).set(ctx.accountant.h).send({ amount: 200000, method: "bank_transfer" });
    const notes = await inbox(ctx.mother.user, "fees");
    expect(notes[1].title).toBe("Payment received: ₦200,000");
    expect(notes[1].body).toMatch(/Remaining balance: ₦250,000/);
    await api().post(`/api/finance/invoices/${id}/payments`).set(ctx.accountant.h).send({ amount: 250000, method: "cash" });
    expect((await inbox(ctx.father.user, "fees")).at(-1).body).toMatch(/fully paid/);
  });

  it("announces each invoice of a bulk run once", async () => {
    const { default: FeeStructure } = await import("../models/FeeStructure.js");
    const fs = await FeeStructure.create({
      name: "Year 7 Day, Term 1", academicYearId: ctx.year._id, academicYearLabel: "2026/2027", termId: ctx.term._id, termLabel: "Term 1",
      yearGroup: "Year 7", boardingStatus: "day", items: [{ name: "Tuition", category: "tuition", amount: 300000 }], createdBy: ctx.admin.user._id,
    });
    const res = await api().post("/api/finance/invoices/bulk").set(ctx.accountant.h).send({
      feeStructureId: String(fs._id), studentIds: [String(ctx.ada.doc._id), String(ctx.zainab.doc._id)], dueDate: new Date(Date.now() + 10 * DAY).toISOString(),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await inbox(ctx.mother.user, "fees")).toHaveLength(1);
    expect(await inbox(ctx.other.user, "fees")).toHaveLength(1);
  });

  describe("reminders", () => {
    const today = () => schoolToday();
    const mkInvoice = (dueOffsetDays, over = {}) => Invoice.create({
      invoiceNumber: `INV-${Math.random().toString(36).slice(2, 8)}`, student: ctx.ada.doc._id, academicYearId: ctx.year._id, academicYearLabel: "2026/2027",
      termId: ctx.term._id, termLabel: "Term 1", items: [{ name: "Tuition", amount: 100000 }], totalAmount: 100000, amountPaid: 0,
      dueDate: new Date(today().getTime() + dueOffsetDays * DAY), ...over,
    });

    it("reminds three days before the due date, once however often the job runs", async () => {
      await mkInvoice(3);
      await runFeeReminders();
      await runFeeReminders();
      const notes = await inbox(ctx.mother.user, "fees");
      expect(notes).toHaveLength(1);
      expect(notes[0].title).toMatch(/^Fees due in 3 days: INV-/);
      expect(await inbox(ctx.father.user, "fees")).toHaveLength(1);
    });

    it("reminds the day after it becomes overdue, then weekly", async () => {
      await mkInvoice(-1);
      await runFeeReminders();
      expect((await inbox(ctx.mother.user, "fees"))[0].title).toMatch(/^Fees overdue/);
      await Notification.deleteMany({});
      await Invoice.deleteMany({});
      await mkInvoice(-8);
      await runFeeReminders();
      expect(await inbox(ctx.mother.user, "fees")).toHaveLength(1);
      await Notification.deleteMany({});
      await Invoice.deleteMany({});
      await mkInvoice(-4); // not a reminder day
      await runFeeReminders();
      expect(await Notification.countDocuments()).toBe(0);
    });

    it("never nags about paid, cancelled or distant invoices", async () => {
      await mkInvoice(3, { amountPaid: 100000, status: "paid" });
      await mkInvoice(-1, { status: "cancelled" });
      await mkInvoice(20);
      await runFeeReminders();
      expect(await Notification.countDocuments()).toBe(0);
    });

    it("counts only what is still owed", async () => {
      await mkInvoice(3, { amountPaid: 40000, status: "partially_paid" });
      await runFeeReminders();
      expect((await inbox(ctx.mother.user, "fees"))[0].body).toMatch(/₦60,000/);
    });
  });
});

describe("admissions", () => {
  const application = (extra = {}) => Application.create({
    applicant: ctx.mother.user._id, studentFirstName: "Baby", studentLastName: "Eze", dateOfBirth: new Date("2020-01-01"),
    gender: "female", yearGroupApplyingFor: "Year 1", status: "draft", ...extra,
  });

  it("tells the applicant at each stage that matters, whoever changes the status", async () => {
    const app = await application();
    expect(await inbox(ctx.mother.user, "admissions")).toHaveLength(0); // creating a draft isn't news

    for (const status of ["submitted", "under_review", "documents_required", "interview_scheduled", "accepted"]) {
      app.status = status;
      await app.save();
    }
    const titles = (await inbox(ctx.mother.user, "admissions")).map((n) => n.title);
    expect(titles).toEqual(["Application received", "Your application is under review", "We need more documents", "Interview scheduled", "An offer of a place"]);
    expect((await inbox(ctx.mother.user, "admissions"))[4].body).toMatch(/Baby Eze has been offered a place/);
    expect(await emails(ctx.mother.user)).toHaveLength(5);
  });

  it("doesn't announce an unchanged status, a withdrawal, or someone else's application", async () => {
    const app = await application({ status: "submitted" });
    app.pushTimeline("submitted", "note", ctx.admin.user._id);
    await app.save();
    app.status = "withdrawn";
    await app.save();
    expect(await Notification.countDocuments()).toBe(0);
    expect(await inbox(ctx.other.user)).toHaveLength(0);
  });

  it("waits for a surrounding transaction (the code that owns it announces afterwards)", async () => {
    const app = await application({ status: "accepted" });
    const session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const doc = await Application.findById(app._id).session(session);
      doc.status = "enrolled";
      await doc.save({ session });
    });
    await session.endSession();
    expect(await Notification.countDocuments()).toBe(0); // not announced from inside the transaction
  });
});

describe("homework and behaviour", () => {
  it("tells the class's students and parents about new homework, in-app only by default", async () => {
    const res = await api().post("/api/assignments").set(ctx.ade.h).send({
      classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), title: "Fractions worksheet", instructions: "Do 1-10",
      dueDate: new Date(Date.now() + 3 * DAY).toISOString(),
    });
    expect(res.status).toBe(201);
    for (const u of [ctx.mother, ctx.father, ctx.other, ctx.ada, ctx.zainab]) {
      const [n] = await inbox(u.user, "assignments");
      expect(n.title).toBe("New homework: Fractions worksheet");
      expect(n.body).toMatch(/^Mathematics · Year 7 Gold\. Due /);
    }
    expect(await Delivery.countDocuments()).toBe(0); // homework doesn't email unless asked
  });

  it("tells guardians about behaviour, but never staff-only notes", async () => {
    const post = (body) => api().post(`/api/students/${ctx.ada.doc._id}/behaviour`).set(ctx.ade.h).send(body);
    await post({ kind: "concern", points: 2, description: "Late three times", staffOnly: true });
    expect(await Notification.countDocuments()).toBe(0);

    await post({ kind: "merit", points: 3, description: "Helped a new student" });
    await post({ kind: "sanction", points: 4, description: "Detention for disrupting class" });
    const notes = await inbox(ctx.mother.user, "behaviour");
    expect(notes.map((n) => n.title)).toEqual(["Ada earned a merit", "A sanction was recorded for Ada"]);
    expect(notes[1].body).toBe("Detention for disrupting class");
    expect(await inbox(ctx.father.user, "behaviour")).toHaveLength(2);
    expect(await inbox(ctx.other.user)).toHaveLength(0);
    expect(await inbox(ctx.ada.user)).toHaveLength(0); // the family hears it; the student isn't pinged
  });
});
