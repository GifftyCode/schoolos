import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Refund from "../models/Refund.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const SECRET = "sk_test_unit_tests";
let ctx;
let fetchMock;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const webhook = (payload) => {
  const raw = JSON.stringify(payload);
  return api().post("/api/webhooks/paystack").set("Content-Type", "application/json").set("x-paystack-signature", crypto.createHmac("sha512", SECRET).update(raw).digest("hex")).send(raw);
};
const discount = (body, u = ctx.admin, invoice = ctx.invoice) => api().post(`/api/finance/invoices/${invoice._id}/discount`).set(u.h).send(body);
const refund = (payment, body, u = ctx.admin) => api().post(`/api/finance/payments/${payment._id}/refund`).set(u.h).send(body);
const fresh = (M, d) => M.findById(d._id);

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) }] });
  await settings.save();
  const year = settings.academicYears[0];
  const mum = await as(ROLES.PARENT, { email: "mum@example.com" });
  const kid = await createUser(ROLES.STUDENT, { email: "ada@students.school.local" });
  const ada = await Student.create({ user: kid._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: mum.user._id }] });
  const admin = await as(ROLES.ADMIN);
  const accountant = await as(ROLES.ACCOUNTANT);
  const principal = await as(ROLES.PRINCIPAL);
  const invoice = await Invoice.create({
    invoiceNumber: "INV-0001", student: ada._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1",
    items: [{ name: "Tuition", amount: 500000 }], totalAmount: 500000, amountPaid: 300000, status: "partially_paid", dueDate: new Date(Date.now() + 864e5),
  });
  const cash = await Payment.create({ receiptNumber: "RCT-0001", invoice: invoice._id, student: ada._id, amount: 100000, method: "cash", recordedBy: accountant.user._id });
  const online = await Payment.create({ receiptNumber: "RCT-0002", invoice: invoice._id, student: ada._id, amount: 200000, method: "paystack", reference: "IH-REF-1", gatewayReference: "IH-REF-1", recordedBy: mum.user._id });
  ctx = { mum, ada, admin, accountant, principal, invoice, cash, online };

  ctx.refundCalls = [];
  fetchMock = vi.fn(async (url, init) => {
    if (String(url).endsWith("/refund")) {
      ctx.refundCalls.push(JSON.parse(init.body));
      if (ctx.refundFails) return reply(400, { status: false, message: "Transaction has already been fully reversed" });
      return reply(200, { status: true, data: { id: 998877, status: "pending" } });
    }
    return reply(404, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("discounts", () => {
  it("an admin takes an amount off, with a recorded reason, and the family is told", async () => {
    const res = await discount({ amount: 50000, reason: "Staff child discount" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const inv = await fresh(Invoice, ctx.invoice);
    expect([inv.totalAmount, inv.discountAmount, inv.status]).toEqual([450000, 50000, "partially_paid"]);
    expect(inv.adjustments[0]).toMatchObject({ kind: "discount", amount: 50000, reason: "Staff child discount" });
    expect(String(inv.adjustments[0].by)).toBe(String(ctx.admin.user._id));
    const [n] = await Notification.find({ user: ctx.mum.user._id, category: "fees" });
    expect(n.title).toBe("Discount applied to INV-0001");
    expect(n.body).toMatch(/₦50,000 was taken off INV-0001 \(Staff child discount\)\. The new balance is ₦150,000/);
  });

  it("can clear the whole balance (a scholarship), which marks the invoice paid", async () => {
    await discount({ amount: 200000, reason: "Full scholarship", kind: "scholarship" });
    const inv = await fresh(Invoice, ctx.invoice);
    expect([inv.totalAmount, inv.status]).toEqual([300000, "paid"]);
    expect(inv.adjustments[0].kind).toBe("scholarship");
  });

  it("can't take off more than is still unpaid, or touch cancelled or paid invoices", async () => {
    const tooMuch = await discount({ amount: 200001, reason: "Oops" });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toMatch(/can't be more than what's still unpaid.*refund/);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { status: "cancelled" });
    expect((await discount({ amount: 10, reason: "Nope" })).status).toBe(400);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { status: "paid", amountPaid: 500000 });
    expect((await discount({ amount: 10, reason: "Nope" })).status).toBe(400);
    expect((await fresh(Invoice, ctx.invoice)).adjustments).toHaveLength(0);
  });

  it("two discounts at once can't together exceed the unpaid amount", async () => {
    const rs = await Promise.all([1, 2].map(() => discount({ amount: 150000, reason: "Concurrent" })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await fresh(Invoice, ctx.invoice)).totalAmount).toBe(350000);
  });

  it("needs a reason and a positive amount, and only administrators may do it", async () => {
    expect((await discount({ amount: 100, reason: "" })).status).toBe(400);
    expect((await discount({ amount: -5, reason: "Negative" })).status).toBe(400);
    for (const u of [ctx.accountant, ctx.principal, ctx.mum]) expect((await discount({ amount: 100, reason: "Not allowed" }, u)).status).toBe(403);
    expect((await discount({ amount: 100, reason: "Where" }, ctx.admin, { _id: "64b000000000000000000000" })).status).toBe(404);
  });

  it("shows the adjustment history with who approved it when finance opens the invoice", async () => {
    await discount({ amount: 1000, reason: "Early payment" });
    const res = await api().get(`/api/finance/invoices/${ctx.invoice._id}`).set(ctx.accountant.h);
    expect(res.body.data.invoice.adjustments[0]).toMatchObject({ amount: 1000, reason: "Early payment", by: { firstName: "Test" } });
  });
});

describe("refunding a payment", () => {
  it("a manual refund is recorded straight away and lowers what's been paid", async () => {
    const res = await refund(ctx.cash, { amount: 40000, reason: "Overpaid in cash", method: "manual" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.refund).toMatchObject({ status: "processed", method: "manual", amount: 40000 });
    expect((await fresh(Payment, ctx.cash)).refundedAmount).toBe(40000);
    const inv = await fresh(Invoice, ctx.invoice);
    expect(inv.amountPaid).toBe(260000);
    expect(ctx.refundCalls).toHaveLength(0); // never touches Paystack
    const [n] = await Notification.find({ user: ctx.mum.user._id, category: "fees" });
    expect(n.title).toBe("Refund of ₦40,000");
  });

  it("an online payment can be sent back through Paystack, in kobo, and settles when Paystack says so", async () => {
    const res = await refund(ctx.online, { amount: 50000, reason: "Duplicate charge", method: "paystack" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.refund).toMatchObject({ status: "processing", gatewayTransaction: "IH-REF-1" });
    expect(ctx.refundCalls[0]).toMatchObject({ transaction: "IH-REF-1", amount: 5_000_000, merchant_note: "Duplicate charge" });
    expect((await fresh(Invoice, ctx.invoice)).amountPaid).toBe(250000);

    expect((await webhook({ event: "refund.processed", data: { transaction_reference: "IH-REF-1", amount: 5_000_000, status: "processed" } })).status).toBe(200);
    const r = await Refund.findOne();
    expect(r.status).toBe("processed");
    expect(r.processedAt).toBeInstanceOf(Date);
    expect((await fresh(Invoice, ctx.invoice)).amountPaid).toBe(250000); // unchanged: already counted
  });

  it("puts the books back if Paystack later fails the refund", async () => {
    await refund(ctx.online, { amount: 50000, reason: "Duplicate charge", method: "paystack" });
    await webhook({ event: "refund.failed", data: { transaction_reference: "IH-REF-1", amount: 5_000_000, status: "failed" } });
    await webhook({ event: "refund.failed", data: { transaction_reference: "IH-REF-1", amount: 5_000_000, status: "failed" } }); // a retry changes nothing
    expect((await Refund.findOne()).status).toBe("failed");
    expect((await fresh(Payment, ctx.online)).refundedAmount).toBe(0);
    expect((await fresh(Invoice, ctx.invoice)).amountPaid).toBe(300000);
  });

  it("changes nothing if Paystack rejects the request", async () => {
    ctx.refundFails = true;
    const res = await refund(ctx.online, { amount: 50000, reason: "Duplicate", method: "paystack" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already been fully reversed/);
    expect(await Refund.countDocuments()).toBe(0);
    expect((await fresh(Payment, ctx.online)).refundedAmount).toBe(0);
    expect((await fresh(Invoice, ctx.invoice)).amountPaid).toBe(300000);
  });

  it("can't refund more than was paid, in total, even concurrently", async () => {
    expect((await refund(ctx.cash, { amount: 100001, reason: "Too much", method: "manual" })).status).toBe(400);
    const rs = await Promise.all([1, 2, 3].map(() => refund(ctx.cash, { amount: 60000, reason: "Race", method: "manual" })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await fresh(Payment, ctx.cash)).refundedAmount).toBe(60000);
    expect((await refund(ctx.cash, { amount: 40000, reason: "The rest", method: "manual" })).status).toBe(201);
    const again = await refund(ctx.cash, { amount: 1, reason: "Nothing left", method: "manual" });
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/at most 0\.00/);
  });

  it("Paystack refunds are only for payments made through Paystack", async () => {
    const res = await refund(ctx.cash, { amount: 1000, reason: "Wrong route", method: "paystack" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Only payments made online/);
    expect(ctx.refundCalls).toHaveLength(0);
  });

  it("refunding the whole of a payment can reopen a paid invoice", async () => {
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 500000, status: "paid" });
    await refund(ctx.online, { amount: 200000, reason: "Fees reversed", method: "manual" });
    const inv = await fresh(Invoice, ctx.invoice);
    expect([inv.amountPaid, inv.status]).toEqual([300000, "partially_paid"]);
  });

  it("resolves a flagged overpayment automatically once it's refunded", async () => {
    const op = await OnlinePayment.create({ reference: "IH-REF-1", invoice: ctx.invoice._id, student: ctx.ada._id, payer: ctx.mum.user._id, amount: 200000, currency: "NGN", status: "paid", payment: ctx.online._id, review: "overpaid", reviewNote: "x" });
    await refund(ctx.online, { amount: 200000, reason: "Overpayment", method: "paystack" });
    expect((await fresh(OnlinePayment, op)).resolvedAt).toBeInstanceOf(Date);
  });

  it("is for administrators only, and needs a reason", async () => {
    for (const u of [ctx.accountant, ctx.principal, ctx.mum]) expect((await refund(ctx.cash, { amount: 1, reason: "Hmm okay", method: "manual" }, u)).status).toBe(403);
    expect((await refund(ctx.cash, { amount: 1, reason: "", method: "manual" })).status).toBe(400);
    expect((await refund(ctx.cash, { amount: 1, reason: "Fine reason", method: "cheque" })).status).toBe(400);
    expect((await api().post("/api/finance/payments/64b000000000000000000000/refund").set(ctx.admin.h).send({ amount: 1, reason: "Gone", method: "manual" })).status).toBe(404);
  });
});

describe("refunding money held without a receipt", () => {
  const held = (over = {}) => OnlinePayment.create({
    reference: "IH-HELD-1", invoice: ctx.invoice._id, student: ctx.ada._id, payer: ctx.mum.user._id, amount: 200000, currency: "NGN", status: "review",
    review: "amount_mismatch", reviewNote: "mismatch", gatewayAmount: 150000, ...over,
  });

  it("returns what Paystack actually took, and resolves the flag", async () => {
    const op = await held();
    const res = await api().post(`/api/finance/online-payments/${op._id}/refund`).set(ctx.admin.h).send({ reason: "Wrong amount charged" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(ctx.refundCalls[0]).toMatchObject({ transaction: "IH-HELD-1", amount: 15_000_000 });
    const after = await fresh(OnlinePayment, op);
    expect([after.refunded, after.resolvedAt instanceof Date]).toEqual([true, true]);
    expect(await Payment.countDocuments()).toBe(2); // no receipt invented
    expect((await fresh(Invoice, ctx.invoice)).amountPaid).toBe(300000);
  });

  it("only once, and only for flagged payments with no receipt", async () => {
    const op = await held();
    const url = `/api/finance/online-payments/${op._id}/refund`;
    const rs = await Promise.all([1, 2].map(() => api().post(url).set(ctx.admin.h).send({ reason: "Twice by mistake" })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(ctx.refundCalls).toHaveLength(1);
    const paid = await OnlinePayment.create({ reference: "IH-OK", invoice: ctx.invoice._id, student: ctx.ada._id, payer: ctx.mum.user._id, amount: 1000, currency: "NGN", status: "paid", payment: ctx.cash._id });
    expect((await api().post(`/api/finance/online-payments/${paid._id}/refund`).set(ctx.admin.h).send({ reason: "Not flagged" })).status).toBe(400);
    expect((await api().post(url).set(ctx.accountant.h).send({ reason: "Not an admin" })).status).toBe(403);
  });

  it("can be tried again if Paystack rejects it", async () => {
    const op = await held();
    ctx.refundFails = true;
    expect((await api().post(`/api/finance/online-payments/${op._id}/refund`).set(ctx.admin.h).send({ reason: "First try" })).status).toBe(400);
    expect((await fresh(OnlinePayment, op)).refunded).toBe(false);
    ctx.refundFails = false;
    expect((await api().post(`/api/finance/online-payments/${op._id}/refund`).set(ctx.admin.h).send({ reason: "Second try" })).status).toBe(201);
  });

  it("a failed refund reopens the flag for finance", async () => {
    const op = await held();
    await api().post(`/api/finance/online-payments/${op._id}/refund`).set(ctx.admin.h).send({ reason: "Return it" });
    await webhook({ event: "refund.failed", data: { transaction_reference: "IH-HELD-1", amount: 15_000_000 } });
    const after = await fresh(OnlinePayment, op);
    expect([after.refunded, after.resolvedAt]).toEqual([false, undefined]);
  });
});

describe("refund list", () => {
  it("shows who, what and why to finance, and nobody else", async () => {
    await refund(ctx.cash, { amount: 1000, reason: "Overcharged lunch", method: "manual" });
    const res = await api().get("/api/finance/refunds").set(ctx.accountant.h);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toMatchObject({ amount: 1000, reason: "Overcharged lunch", invoice: "INV-0001", receipt: "RCT-0001", status: "processed" });
    expect((await api().get("/api/finance/refunds?status=failed").set(ctx.accountant.h)).body.data.items).toHaveLength(0);
    expect((await api().get("/api/finance/refunds").set(ctx.mum.h)).status).toBe(403);
  });
});
