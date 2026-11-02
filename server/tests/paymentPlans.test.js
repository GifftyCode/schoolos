import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import Invoice from "../models/Invoice.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { installmentSchedule } from "../utils/financeHelpers.js";
import { runFeeReminders } from "../services/scheduler.js";
import { schoolToday } from "../utils/schoolDate.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const inDays = (n) => new Date(schoolToday().getTime() + n * DAY);
const ymd = (n) => inDays(n).toISOString().slice(0, 10);
const plan = (parts, u = ctx.accountant, invoice = ctx.invoice) => api().put(`/api/finance/invoices/${invoice._id}/plan`).set(u.h).send({ installments: parts });
const thirds = (a = 10, b = 40, c = 70) => [{ amount: 150000, dueDate: ymd(a) }, { amount: 150000, dueDate: ymd(b) }, { amount: 150000, dueDate: ymd(c) }];
const fresh = () => Invoice.findById(ctx.invoice._id);
const inbox = (cat = "fees") => Notification.find({ user: ctx.mum.user._id, category: cat }).sort({ createdAt: 1 });

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * DAY), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + 90 * DAY) }] });
  await settings.save();
  const year = settings.academicYears[0];
  const mum = await as(ROLES.PARENT, { email: "mum@example.com" });
  const kid = await createUser(ROLES.STUDENT, { firstName: "Ada", email: "ada@students.school.local" });
  const ada = await Student.create({ user: kid._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: mum.user._id }] });
  const accountant = await as(ROLES.ACCOUNTANT);
  const admin = await as(ROLES.ADMIN);
  const teacher = await as(ROLES.TEACHER);
  const invoice = await Invoice.create({
    invoiceNumber: "INV-0001", student: ada._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1",
    items: [{ name: "Tuition", amount: 450000 }], totalAmount: 450000, amountPaid: 0, dueDate: inDays(30),
  });
  ctx = { mum, ada, accountant, admin, teacher, invoice, year };
});

describe("setting a plan", () => {
  it("splits an invoice into dated instalments and makes the last date the invoice's due date", async () => {
    const res = await plan(thirds());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const inv = await fresh();
    expect(inv.plan.installments).toHaveLength(3);
    expect(inv.dueDate.toISOString().slice(0, 10)).toBe(ymd(70));
    expect(inv.plan.originalDueDate.toISOString().slice(0, 10)).toBe(ymd(30));
    expect(String(inv.plan.setBy)).toBe(String(ctx.accountant.user._id));
    expect(res.body.data.invoice.schedule.map((r) => r.state)).toEqual(["upcoming", "upcoming", "upcoming"]);
  });

  it("tells the family once, spelling out each instalment", async () => {
    await plan(thirds());
    const [n] = await inbox();
    expect(n.title).toBe("Payment plan for INV-0001");
    expect(n.body).toMatch(/3 instalments: ₦150,000 by .*, ₦150,000 by .*, ₦150,000 by /);
    expect(await inbox()).toHaveLength(1);
  });

  it("can be replaced, remembering the original due date, and removed to restore it", async () => {
    await plan(thirds());
    await plan([{ amount: 250000, dueDate: ymd(15) }, { amount: 200000, dueDate: ymd(45) }]);
    let inv = await fresh();
    expect(inv.plan.installments).toHaveLength(2);
    expect(inv.plan.originalDueDate.toISOString().slice(0, 10)).toBe(ymd(30)); // still the very first date
    const res = await api().delete(`/api/finance/invoices/${ctx.invoice._id}/plan`).set(ctx.accountant.h);
    expect(res.status).toBe(200);
    inv = await fresh();
    expect(inv.plan).toBeUndefined();
    expect(inv.dueDate.toISOString().slice(0, 10)).toBe(ymd(30));
    expect((await api().delete(`/api/finance/invoices/${ctx.invoice._id}/plan`).set(ctx.accountant.h)).status).toBe(400);
  });

  it("must add up to the invoice exactly, with sensible dates and counts", async () => {
    const short = await plan([{ amount: 100000, dueDate: ymd(10) }, { amount: 100000, dueDate: ymd(20) }]);
    expect(short.status).toBe(400);
    expect(short.body.message).toMatch(/add up to 200000.00 but the invoice is 450000.00/);
    expect((await plan([{ amount: 450000, dueDate: ymd(10) }])).status).toBe(400); // one part isn't a plan
    expect((await plan(Array.from({ length: 13 }, (_, i) => ({ amount: 450000 / 13, dueDate: ymd(i + 1) })))).status).toBe(400);
    const order = await plan([{ amount: 225000, dueDate: ymd(20) }, { amount: 225000, dueDate: ymd(10) }]);
    expect(order.status).toBe(400);
    expect(order.body.message).toMatch(/after the one before/);
    expect((await plan([{ amount: 225000, dueDate: ymd(10) }, { amount: 225000, dueDate: ymd(10) }])).status).toBe(400);
    expect((await plan([{ amount: 225000, dueDate: "garbage" }, { amount: 225000, dueDate: ymd(10) }])).status).toBe(400);
    expect((await plan([{ amount: 0, dueDate: ymd(5) }, { amount: 450000, dueDate: ymd(10) }])).status).toBe(400);
    expect((await fresh()).plan).toBeUndefined();
  });

  it("won't set an unpaid instalment in the past, but allows a past date for a part already paid", async () => {
    const past = await plan([{ amount: 225000, dueDate: ymd(-5) }, { amount: 225000, dueDate: ymd(20) }]);
    expect(past.status).toBe(400);
    expect(past.body.message).toMatch(/Instalment 1 is due in the past but hasn't been paid/);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 225000, status: "partially_paid" });
    expect((await plan([{ amount: 225000, dueDate: ymd(-5) }, { amount: 225000, dueDate: ymd(20) }])).status).toBe(200);
  });

  it("is for finance staff, and only for open invoices", async () => {
    expect((await plan(thirds(), ctx.admin)).status).toBe(200);
    for (const u of [ctx.mum, ctx.teacher]) {
      expect((await plan(thirds(), u)).status).toBe(403);
      expect((await api().delete(`/api/finance/invoices/${ctx.invoice._id}/plan`).set(u.h)).status).toBe(403);
    }
    await Invoice.updateOne({ _id: ctx.invoice._id }, { status: "cancelled" });
    expect((await plan(thirds())).status).toBe(400);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { status: "paid", amountPaid: 450000 });
    expect((await plan(thirds())).status).toBe(400);
    expect((await plan(thirds(), ctx.accountant, { _id: "64b000000000000000000000" })).status).toBe(404);
  });
});

describe("how the schedule reads", () => {
  const mk = (over = {}) => ({ totalAmount: 450000, amountPaid: 0, dueDate: inDays(70), plan: { installments: [
    { amount: 150000, dueDate: inDays(-10) }, { amount: 150000, dueDate: inDays(0) }, { amount: 150000, dueDate: inDays(30) }] }, ...over });

  it("money fills the instalments in order", () => {
    const s = installmentSchedule(mk({ amountPaid: 200000 }));
    expect(s.rows.map((r) => [r.state, r.paid, r.due])).toEqual([["paid", 150000, 0], ["partial", 50000, 100000], ["upcoming", 0, 150000]]);
    expect(s.next.label).toBe("Instalment 2");
    expect(s.dueNow).toBe(100000); // the second falls due today
  });

  it("an unpaid past instalment is overdue and counts as due now", () => {
    const s = installmentSchedule(mk());
    expect(s.rows.map((r) => r.state)).toEqual(["overdue", "upcoming", "upcoming"]);
    expect(s.dueNow).toBe(300000); // first overdue + second due today
  });

  it("paying off the overdue part clears the overdue state", () => {
    const s = installmentSchedule(mk({ amountPaid: 150000 }));
    expect(s.rows[0].state).toBe("paid");
    expect(s.rows[1].state).toBe("upcoming"); // due today isn't overdue until tomorrow
  });

  it("a later discount comes off the end; a refund reopens the earlier parts", () => {
    const discounted = installmentSchedule(mk({ totalAmount: 400000 }));
    expect(discounted.rows.map((r) => r.amount)).toEqual([150000, 150000, 100000]);
    const refunded = installmentSchedule(mk({ amountPaid: 450000 - 0 }));
    expect(refunded.rows.every((r) => r.state === "paid")).toBe(true);
    const after = installmentSchedule(mk({ amountPaid: 300000 }));
    expect(after.rows.map((r) => r.state)).toEqual(["paid", "paid", "upcoming"]);
  });

  it("has no schedule without a plan", () => {
    expect(installmentSchedule({ totalAmount: 1, amountPaid: 0, dueDate: new Date() })).toBeNull();
  });

  it("a family sees the schedule and what's due now, and the invoice is overdue only when an instalment is", async () => {
    // First instalment was due last week and is unpaid; the final date is far away.
    await Invoice.updateOne({ _id: ctx.invoice._id }, { plan: { installments: [{ amount: 225000, dueDate: inDays(-7) }, { amount: 225000, dueDate: inDays(60) }], setAt: new Date() }, dueDate: inDays(60) });
    const res = await api().get(`/api/finance/invoices/${ctx.invoice._id}`).set(ctx.mum.h);
    const inv = res.body.data.invoice;
    expect(inv.status).toBe("overdue");
    expect(inv.dueNow).toBe(225000);
    expect(inv.schedule.map((r) => r.state)).toEqual(["overdue", "upcoming"]);
    expect(inv.nextDue.label).toBe("Instalment 1");
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 225000 });
    const after = (await api().get(`/api/finance/invoices/${ctx.invoice._id}`).set(ctx.mum.h)).body.data.invoice;
    expect(after.status).toBe("partially_paid");
    expect(after.dueNow).toBe(0);
  });

  it("shows plans in invoice lists too", async () => {
    await plan(thirds());
    const list = (await api().get(`/api/finance/invoices?studentId=${ctx.ada._id}`).set(ctx.mum.h)).body.data.items;
    expect(list[0].schedule).toHaveLength(3);
  });
});

describe("reminders follow the instalments", () => {
  const setPlan = (parts) => Invoice.updateOne({ _id: ctx.invoice._id }, { plan: { installments: parts, setAt: new Date() }, dueDate: parts.at(-1).dueDate });

  it("reminds three days before an instalment, naming it and its amount, once", async () => {
    await setPlan([{ amount: 150000, dueDate: inDays(3) }, { amount: 300000, dueDate: inDays(60) }]);
    await runFeeReminders();
    await runFeeReminders();
    const notes = await inbox();
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("Fees due in 3 days: INV-0001");
    expect(notes[0].body).toMatch(/Instalment 1 \(₦150,000\) of Ada's Term 1 fees is due on/);
  });

  it("an overdue instalment is chased the day after, and the next one has its own reminder", async () => {
    await setPlan([{ amount: 150000, dueDate: inDays(-1) }, { amount: 300000, dueDate: inDays(3) }]);
    await runFeeReminders();
    const titles = (await inbox()).map((n) => n.title);
    expect(titles).toEqual(["Fees overdue: INV-0001"]); // the overdue part leads; the later one isn't chased in the same run
    await Notification.deleteMany({});
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 150000 });
    await runFeeReminders();
    expect((await inbox())[0].title).toBe("Fees due in 3 days: INV-0001");
    expect((await inbox())[0].body).toMatch(/Instalment 2 \(₦300,000\)/);
  });

  it("stays quiet when the next instalment is far off, even if the invoice is on the books", async () => {
    await setPlan([{ amount: 150000, dueDate: inDays(30) }, { amount: 300000, dueDate: inDays(60) }]);
    await runFeeReminders();
    expect(await Notification.countDocuments()).toBe(0);
  });

  it("invoices without a plan are reminded exactly as before", async () => {
    await Invoice.updateOne({ _id: ctx.invoice._id }, { dueDate: inDays(3) });
    await runFeeReminders();
    const [n] = await inbox();
    expect(n.body).toBe("₦450,000 for Ada's Term 1 fees is due on " + new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(inDays(3)) + ".");
  });
});
