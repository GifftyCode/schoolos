import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const binary = (res, cb) => { res.buffer(true).parse((r, done) => { const chunks = []; r.on("data", (c) => chunks.push(c)); r.on("end", () => done(null, Buffer.concat(chunks))); }); return cb ? res.then(cb) : res; };
const get = (path, u) => binary(api().get(path).set(u.h));

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) }] });
  await settings.save();
  const year = settings.academicYears[0];
  const mum = await as(ROLES.PARENT);
  const other = await as(ROLES.PARENT);
  const mk = async (n, guardian) => {
    const u = await createUser(ROLES.STUDENT, { firstName: n === 1 ? "Ada" : "Zain", email: `k${n}@students.school.local` });
    return Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: guardian.user._id }] });
  };
  const ada = await mk(1, mum);
  const zain = await mk(2, other);
  const accountant = await as(ROLES.ACCOUNTANT);
  const teacher = await as(ROLES.TEACHER);
  const invoice = await Invoice.create({
    invoiceNumber: "INV-0001", student: ada._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1",
    items: [{ name: "Tuition", amount: 450000 }, { name: "Uniform", amount: 50000 }], discountAmount: 25000, discountReason: "Sibling discount", totalAmount: 475000, amountPaid: 300000, status: "partially_paid", dueDate: new Date(Date.now() + 864e5),
  });
  const pay = (n, amount, method = "bank_transfer") => Payment.create({ receiptNumber: `RCT-000${n}`, invoice: invoice._id, student: ada._id, amount, method, reference: `REF${n}`, recordedBy: accountant.user._id });
  const p1 = await pay(1, 200000);
  const p2 = await pay(2, 100000, "paystack");
  await Invoice.create({ invoiceNumber: "INV-0002", student: zain._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1", items: [{ name: "Tuition", amount: 1000 }], totalAmount: 1000, dueDate: new Date(Date.now() + 864e5) });
  ctx = { mum, other, ada, zain, accountant, teacher, invoice, p1, p2, year };
});

const isPdf = (res) => res.body.slice(0, 5).toString() === "%PDF-";

describe("receipt PDF", () => {
  it("a guardian and finance staff can download it", async () => {
    for (const u of [ctx.mum, ctx.accountant]) {
      const res = await get(`/api/finance/payments/${ctx.p1._id}/receipt.pdf`, u);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("application/pdf");
      expect(res.headers["content-disposition"]).toContain("Receipt_RCT-0001.pdf");
      expect(res.headers["cache-control"]).toMatch(/no-store/);
      expect(isPdf(res)).toBe(true);
      expect(res.body.length).toBeGreaterThan(2000);
    }
  });

  it("works for online payments too", async () => {
    expect((await get(`/api/finance/payments/${ctx.p2._id}/receipt.pdf`, ctx.mum)).status).toBe(200);
  });

  it("is private to the child's family and finance", async () => {
    expect((await get(`/api/finance/payments/${ctx.p1._id}/receipt.pdf`, ctx.other)).status).toBe(403);
    expect((await get(`/api/finance/payments/${ctx.p1._id}/receipt.pdf`, ctx.teacher)).status).toBe(403);
    expect((await api().get(`/api/finance/payments/${ctx.p1._id}/receipt.pdf`)).status).toBe(401);
    expect((await get("/api/finance/payments/64b000000000000000000000/receipt.pdf", ctx.mum)).status).toBe(404);
    expect((await get("/api/finance/payments/nope/receipt.pdf", ctx.mum)).status).toBe(404);
  });
});

describe("fee statement PDF", () => {
  it("covers a student's invoices and payments", async () => {
    const res = await get(`/api/finance/statement/${ctx.ada._id}.pdf`, ctx.mum);
    expect(res.status).toBe(200);
    expect(isPdf(res)).toBe(true);
    expect(res.headers["content-disposition"]).toContain("Statement_STU-1.pdf");
  });

  it("can be limited to one academic year, and is fine when there is nothing to show", async () => {
    expect((await get(`/api/finance/statement/${ctx.ada._id}.pdf?academicYearId=${ctx.year._id}`, ctx.accountant)).status).toBe(200);
    expect((await get(`/api/finance/statement/${ctx.ada._id}.pdf?academicYearId=64b000000000000000000000`, ctx.accountant)).status).toBe(200);
    expect((await get(`/api/finance/statement/${ctx.ada._id}.pdf?academicYearId=garbage`, ctx.accountant)).status).toBe(200);
  });

  it("is private to the child's family and finance", async () => {
    expect((await get(`/api/finance/statement/${ctx.ada._id}.pdf`, ctx.other)).status).toBe(403);
    expect((await get(`/api/finance/statement/${ctx.zain._id}.pdf`, ctx.mum)).status).toBe(403);
    expect((await get(`/api/finance/statement/${ctx.ada._id}.pdf`, ctx.teacher)).status).toBe(403);
    expect((await get("/api/finance/statement/nope.pdf", ctx.accountant)).status).toBe(404);
  });
});
