import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import Invoice from "../models/Invoice.js";
import Notification from "../models/Notification.js";
import Scholarship from "../models/Scholarship.js";
import { ROLES } from "../utils/roles.js";
import { awardFor } from "../services/scholarships.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const ITEMS = [{ name: "Tuition", category: "tuition", amount: 400000 }, { name: "Bus", category: "transport", amount: 100000 }];
const award = (over = {}) => api().post("/api/scholarships").set(ctx.admin.h).send({ studentId: String(ctx.ada._id), academicYearId: String(ctx.year._id), name: "Academic Excellence", category: "academic", kind: "percent", value: 50, covers: ["tuition"], ...over });
const issue = (term = 0, student = ctx.ada) => api().post("/api/finance/invoices").set(ctx.admin.h).send({ studentId: String(student._id), academicYearId: String(ctx.year._id), termId: String(ctx.year.terms[term]._id), items: ITEMS, dueDate: new Date(Date.now() + 864e5).toISOString() });
const invoiceOf = async (student = ctx.ada, term = 0) => Invoice.findOne({ student: student._id, termId: ctx.year.terms[term]._id });

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 300 * 864e5), isCurrent: true, terms: [
    { name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) },
    { name: "Term 2", startDate: new Date(Date.now() + 100 * 864e5), endDate: new Date(Date.now() + 190 * 864e5) },
  ] });
  await settings.save();
  const year = settings.academicYears[0];
  const mum = await as(ROLES.PARENT, { firstName: "Ngozi" });
  const other = await as(ROLES.PARENT);
  const kid = async (n, guardian) => {
    const u = await createUser(ROLES.STUDENT, { firstName: n === 1 ? "Ada" : "Zain", email: `k${n}@students.school.local` });
    return Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: guardian.user._id }] });
  };
  const ada = await kid(1, mum);
  const zain = await kid(2, other);
  const admin = await as(ROLES.ADMIN);
  const principal = await as(ROLES.PRINCIPAL);
  const accountant = await as(ROLES.ACCOUNTANT);
  const teacher = await as(ROLES.TEACHER);
  ctx = { year, mum, other, ada, zain, admin, principal, accountant, teacher };
});

describe("what a scholarship takes off", () => {
  const inv = (over = {}) => ({ items: ITEMS, totalAmount: 500000, amountPaid: 0, ...over });
  const s = (over) => ({ status: "active", kind: "percent", value: 50, covers: [], capPerInvoice: null, ...over });
  it("a percentage of the fees it covers, or of everything if it covers all", () => {
    expect(awardFor(s({ covers: ["tuition"] }), inv())).toBe(200000);
    expect(awardFor(s(), inv())).toBe(250000);
    expect(awardFor(s({ covers: ["boarding"] }), inv())).toBe(0);
  });
  it("a fixed amount, the cap, and never more than is unpaid", () => {
    expect(awardFor(s({ kind: "fixed", value: 30000 }), inv())).toBe(30000);
    expect(awardFor(s({ kind: "fixed", value: 900000, covers: ["transport"] }), inv())).toBe(100000); // can't exceed what it covers
    expect(awardFor(s({ capPerInvoice: 50000 }), inv())).toBe(50000);
    expect(awardFor(s({ value: 100 }), inv({ totalAmount: 500000, amountPaid: 450000 }))).toBe(50000);
  });
});

describe("awarding", () => {
  it("leaders award it; finance staff and leaders can view; teachers can't do either", async () => {
    expect((await award()).status).toBe(201);
    expect((await api().post("/api/scholarships").set(ctx.principal.h).send({ studentId: String(ctx.zain._id), academicYearId: String(ctx.year._id), name: "Sports", kind: "fixed", value: 1000 })).status).toBe(201);
    expect((await award({ name: "No" , studentId: String(ctx.ada._id) })).status).toBe(201);
    const acc = await api().post("/api/scholarships").set(ctx.accountant.h).send({ studentId: String(ctx.ada._id), academicYearId: String(ctx.year._id), name: "Mine", kind: "fixed", value: 1 });
    expect(acc.status).toBe(403);
    expect((await api().get("/api/scholarships").set(ctx.accountant.h)).status).toBe(200);
    expect((await api().get("/api/scholarships").set(ctx.teacher.h)).status).toBe(403);
    expect((await api().get("/api/scholarships").set(ctx.mum.h)).status).toBe(403);
  });
  it("rejects nonsense: over 100%, an unknown student, year or term", async () => {
    expect((await award({ value: 150 })).status).toBe(400);
    expect((await award({ studentId: "507f1f77bcf86cd799439011" })).status).toBe(404);
    expect((await award({ academicYearId: "507f1f77bcf86cd799439011" })).status).toBe(400);
    expect((await award({ termIds: ["507f1f77bcf86cd799439011"] })).status).toBe(400);
  });
  it("tells the family", async () => {
    await award();
    const n = await Notification.findOne({ user: ctx.mum.user._id, category: "fees" });
    expect(n.title).toBe("A scholarship was awarded to Ada");
  });
});

describe("applied when invoices are issued", () => {
  it("comes off a new invoice automatically, is recorded as a scholarship, and the parent gets one notice with the final amount", async () => {
    await award();
    const res = await issue();
    expect(res.status).toBe(201);
    const inv = await invoiceOf();
    expect(inv.totalAmount).toBe(300000); // 500,000 less 50% of 400,000 tuition
    expect(inv.discountAmount).toBe(200000);
    expect(inv.adjustments[0]).toMatchObject({ kind: "scholarship", amount: 200000 });
    expect(inv.adjustments[0].reason).toContain("Academic Excellence");
    const notes = await Notification.find({ user: ctx.mum.user._id, title: /invoice|Discount/i });
    expect(notes.map((x) => x.title)).toEqual(["New invoice " + inv.invoiceNumber]);
    expect(notes[0].body).toContain("300"); // the discounted total
    expect((await Scholarship.findOne()).applied).toHaveLength(1);
  });
  it("applies to bulk-generated invoices too, and only to the student who holds it", async () => {
    await award();
    const made = await api().post("/api/finance/fee-structures").set(ctx.admin.h).send({ name: "Term 1 fees", yearGroup: "Year 7", academicYearId: String(ctx.year._id), termId: String(ctx.year.terms[0]._id), items: ITEMS });
    expect(made.status).toBe(201);
    const fs = made.body.data.feeStructure;
    const bulk = await api().post("/api/finance/invoices/bulk").set(ctx.admin.h).send({ feeStructureId: String(fs._id), studentIds: [String(ctx.ada._id), String(ctx.zain._id)], dueDate: new Date(Date.now() + 864e5).toISOString() });
    expect(bulk.status).toBe(201);
    expect((await invoiceOf(ctx.ada)).totalAmount).toBe(300000);
    expect((await invoiceOf(ctx.zain)).totalAmount).toBe(500000);
  });
  it("only for the terms it names, and never twice for one invoice", async () => {
    await award({ termIds: [String(ctx.year.terms[1]._id)] });
    await issue(0);
    expect((await invoiceOf(ctx.ada, 0)).totalAmount).toBe(500000); // term 1 is not covered
    await issue(1);
    expect((await invoiceOf(ctx.ada, 1)).totalAmount).toBe(300000);
    const id = (await Scholarship.findOne())._id;
    const again = await api().post(`/api/scholarships/${id}/apply`).set(ctx.admin.h);
    expect(again.body.data.applied).toEqual([]); // term 2's invoice already has it
    expect((await invoiceOf(ctx.ada, 1)).totalAmount).toBe(300000);
  });
  it("two scholarships stack, and together never take more than is owed", async () => {
    await award({ name: "Merit", value: 60, covers: [] }); // 300,000
    await award({ name: "Sponsor", value: 80, covers: [] }); // 400,000: only 200,000 left to give
    await issue();
    const inv = await invoiceOf();
    expect(inv.totalAmount).toBe(0);
    expect(inv.adjustments.map((a) => a.amount)).toEqual([300000, 200000]);
  });
  it("a suspended scholarship isn't applied; reinstating it makes it count again", async () => {
    const id = (await award()).body.data.id;
    expect((await api().post(`/api/scholarships/${id}/suspend`).set(ctx.admin.h).send({ reason: "Grades below 70%" })).status).toBe(200);
    await issue(0);
    expect((await invoiceOf(ctx.ada, 0)).totalAmount).toBe(500000);
    await api().post(`/api/scholarships/${id}/reinstate`).set(ctx.admin.h).send({});
    await issue(1);
    expect((await invoiceOf(ctx.ada, 1)).totalAmount).toBe(300000);
    const n = await Notification.findOne({ user: ctx.mum.user._id, title: /was paused/ });
    expect(n.body).toContain("Grades below 70%");
  });
  it("an ended scholarship can't be restarted", async () => {
    const id = (await award()).body.data.id;
    await api().post(`/api/scholarships/${id}/end`).set(ctx.admin.h).send({});
    expect((await api().post(`/api/scholarships/${id}/reinstate`).set(ctx.admin.h).send({})).status).toBe(400);
    expect((await api().post(`/api/scholarships/${id}/apply`).set(ctx.admin.h)).status).toBe(400);
  });
});

describe("an award made part-way through a term", () => {
  it("can be applied to the invoice that already exists, with a notice", async () => {
    await issue(0);
    expect((await invoiceOf()).totalAmount).toBe(500000);
    const res = await award({ applyNow: true });
    expect(res.body.data.applied).toHaveLength(1);
    expect((await invoiceOf()).totalAmount).toBe(300000);
    expect(await Notification.countDocuments({ user: ctx.mum.user._id, title: /Discount applied/ })).toBe(1);
  });
  it("doesn't apply to a paid invoice, and is capped by what is still unpaid", async () => {
    await issue(0);
    const inv = await invoiceOf();
    await Invoice.updateOne({ _id: inv._id }, { $set: { amountPaid: 450000 } });
    await award({ value: 100, covers: [], name: "Full", applyNow: true });
    const after = await invoiceOf();
    expect(after.totalAmount).toBe(450000); // only the 50,000 unpaid could be taken off
  });
});

describe("reading", () => {
  it("lists with totals, summarises, and flags reviews coming due", async () => {
    await award({ reviewDate: new Date(Date.now() + 10 * 864e5).toISOString(), conditions: "Keep 70%" });
    await issue();
    const list = (await api().get("/api/scholarships").set(ctx.accountant.h)).body.data.items;
    expect(list[0]).toMatchObject({ name: "Academic Excellence", totalApplied: 200000, invoices: 1, status: "active" });
    expect(list[0].student.name).toContain("Ada");
    const sum = (await api().get("/api/scholarships/summary").set(ctx.admin.h)).body.data;
    expect(sum).toMatchObject({ awards: 1, active: 1, totalApplied: 200000, reviewsDue: 1 });
    expect(sum.byCategory[0]).toMatchObject({ category: "academic", applied: 200000 });
    expect((await api().get("/api/scholarships?reviewDue=1").set(ctx.admin.h)).body.data.items).toHaveLength(1);
    expect((await api().get("/api/scholarships?search=zain").set(ctx.admin.h)).body.data.items).toHaveLength(0);
  });
  it("a parent sees their child's awards (without the sponsor or internal notes); another parent can't", async () => {
    await award({ sponsor: "Old Boys Association", notes: "Internal: board decision", conditions: "Keep 70%" });
    const mine = await api().get(`/api/scholarships/student/${ctx.ada._id}`).set(ctx.mum.h);
    expect(mine.status).toBe(200);
    expect(mine.body.data.items[0]).toMatchObject({ name: "Academic Excellence", conditions: "Keep 70%" });
    expect(JSON.stringify(mine.body)).not.toMatch(/Old Boys|board decision/);
    expect((await api().get(`/api/scholarships/student/${ctx.ada._id}`).set(ctx.other.h)).status).toBe(403);
  });
  it("editing changes future invoices only", async () => {
    const id = (await award()).body.data.id;
    await issue(0);
    expect((await api().patch(`/api/scholarships/${id}`).set(ctx.admin.h).send({ value: 25 })).status).toBe(200);
    expect((await invoiceOf(ctx.ada, 0)).totalAmount).toBe(300000); // unchanged
    await issue(1);
    expect((await invoiceOf(ctx.ada, 1)).totalAmount).toBe(400000); // 25% of 400,000 off
    expect((await api().patch(`/api/scholarships/${id}`).set(ctx.admin.h).send({ kind: "percent", value: 120 })).status).toBe(400);
  });
});
