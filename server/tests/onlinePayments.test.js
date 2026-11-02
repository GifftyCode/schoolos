import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import OnlinePayment from "../models/OnlinePayment.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const SECRET = "sk_test_unit_tests";
let ctx;
let fetchMock;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const sign = (body) => crypto.createHmac("sha512", SECRET).update(body).digest("hex");
const webhook = (payload, signature) => {
  const raw = JSON.stringify(payload);
  return api().post("/api/webhooks/paystack").set("Content-Type", "application/json").set("x-paystack-signature", signature ?? sign(raw)).send(raw);
};
const charge = (reference, over = {}) => ({ event: "charge.success", data: { reference, status: "success", amount: 20_000_000, currency: "NGN", channel: "card", paid_at: new Date().toISOString(), ...over } });
const pay = (u, invoice, body = {}) => api().post(`/api/finance/invoices/${invoice._id}/pay-online`).set(u.h).send(body);
const startPay = async (u = ctx.mum, amount) => (await pay(u, ctx.invoice, amount ? { amount } : {})).body.data;
const fresh = () => Invoice.findById(ctx.invoice._id);

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) }] });
  await settings.save();
  const year = settings.academicYears[0];
  const mum = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", email: "ngozi@example.com" });
  const other = await as(ROLES.PARENT, { email: "other@example.com" });
  const kidUser = await createUser(ROLES.STUDENT, { email: "ada@students.school.local" });
  const ada = await Student.create({ user: kidUser._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: mum.user._id }] });
  const accountant = await as(ROLES.ACCOUNTANT);
  const admin = await as(ROLES.ADMIN);
  const invoice = await Invoice.create({
    invoiceNumber: "INV-0001", student: ada._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1",
    items: [{ name: "Tuition", amount: 450000 }], totalAmount: 450000, amountPaid: 0, dueDate: new Date(Date.now() + 14 * 864e5),
  });
  ctx = { mum, other, ada, accountant, admin, invoice };

  // A fake Paystack: initialize hands back a checkout URL, verify reports whatever the test set.
  ctx.gateway = { verify: () => ({ status: "success", reference: "x", amount: 0, currency: "NGN" }) };
  fetchMock = vi.fn(async (url, init) => {
    if (String(url).endsWith("/transaction/initialize")) {
      const sent = JSON.parse(init.body);
      ctx.initialized = sent;
      return reply(200, { status: true, data: { authorization_url: `https://checkout.paystack.com/${sent.reference}`, access_code: "ac", reference: sent.reference } });
    }
    const ref = decodeURIComponent(String(url).split("/transaction/verify/")[1]);
    const op = await OnlinePayment.findOne({ reference: ref });
    return reply(200, { status: true, data: { reference: ref, status: "success", amount: op ? Math.round(op.amount * 100) : 0, currency: "NGN", channel: "card", ...ctx.gateway.override } });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("starting a payment", () => {
  it("creates a pending attempt and sends the parent to Paystack, in kobo", async () => {
    const res = await pay(ctx.mum, ctx.invoice);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.authorizationUrl).toBe(`https://checkout.paystack.com/${res.body.data.reference}`);
    expect(res.body.data.amount).toBe(450000);
    expect(ctx.initialized).toMatchObject({ email: "ngozi@example.com", amount: 45000000, currency: "NGN", callback_url: "http://localhost:5173/dashboard/fees/payment-complete" });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${SECRET}`);
    const op = await OnlinePayment.findOne();
    expect([op.status, op.amount]).toEqual(["pending", 450000]);
    expect(await Payment.countDocuments()).toBe(0); // nothing is booked until Paystack confirms
  });

  it("allows part payment within the balance, and not beyond it or below the minimum", async () => {
    expect((await pay(ctx.mum, ctx.invoice, { amount: 100000 })).status).toBe(201);
    expect((await pay(ctx.mum, ctx.invoice, { amount: 450001 })).status).toBe(400);
    expect((await pay(ctx.mum, ctx.invoice, { amount: 50 })).status).toBe(400);
    expect((await pay(ctx.mum, ctx.invoice, { amount: -5 })).status).toBe(400);
  });

  it("lets the last small balance be paid even if it is under the minimum", async () => {
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 449950, status: "partially_paid" });
    expect((await pay(ctx.mum, ctx.invoice)).status).toBe(201);
  });

  it("only the child's own guardian can pay", async () => {
    expect((await pay(ctx.other, ctx.invoice)).status).toBe(403);
    expect((await pay(ctx.accountant, ctx.invoice)).status).toBe(403);
    expect((await api().post(`/api/finance/invoices/${ctx.invoice._id}/pay-online`).send({})).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses paid, cancelled or unknown invoices", async () => {
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 450000, status: "paid" });
    expect((await pay(ctx.mum, ctx.invoice)).status).toBe(400);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 0, status: "cancelled" });
    expect((await pay(ctx.mum, ctx.invoice)).status).toBe(400);
    expect((await api().post("/api/finance/invoices/64b000000000000000000000/pay-online").set(ctx.mum.h).send({})).status).toBe(404);
  });

  it("says plainly when online payment isn't set up, and when Paystack is down", async () => {
    const options = await api().get("/api/finance/payment-options").set(ctx.mum.h);
    expect(options.body.data).toEqual({ online: true, minimum: 100 });
    fetchMock.mockRejectedValueOnce(new Error("ECONNRESET"));
    const down = await pay(ctx.mum, ctx.invoice);
    expect(down.status).toBe(502);
    expect(down.body.message).toMatch(/couldn't reach the payment provider/);
    expect(await OnlinePayment.countDocuments()).toBe(0); // no half-created attempt
  });
});

describe("confirming a payment", () => {
  it("the return page verifies with Paystack, records the receipt and updates the invoice", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    const res = await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.payment).toMatchObject({ status: "paid", amount: 200000, receiptNumber: expect.stringMatching(/^RCT-/) });
    const inv = await fresh();
    expect([inv.amountPaid, inv.status]).toEqual([200000, "partially_paid"]);
    const [p] = await Payment.find();
    expect([p.method, p.amount, p.gatewayReference, String(p.recordedBy)]).toEqual(["paystack", 200000, reference, String(ctx.mum.user._id)]);
  });

  it("tells the family it was received, once", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h);
    await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h);
    const notes = await Notification.find({ user: ctx.mum.user._id, category: "fees" });
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("Payment received: ₦200,000");
  });

  it("the webhook records it too, and the page and webhook never double-count", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    expect((await webhook(charge(reference))).status).toBe(200);
    expect((await webhook(charge(reference))).status).toBe(200); // Paystack retries
    await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h);
    expect(await Payment.countDocuments()).toBe(1);
    expect((await fresh()).amountPaid).toBe(200000);
  });

  it("a webhook and the return page arriving together still record one payment", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await Promise.all([
      webhook(charge(reference)), webhook(charge(reference)),
      api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h),
      api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h),
    ]);
    expect(await Payment.countDocuments()).toBe(1);
    expect((await fresh()).amountPaid).toBe(200000);
    expect(await Notification.countDocuments({ user: ctx.mum.user._id })).toBe(1);
  });

  it("paying the full balance marks the invoice paid", async () => {
    const { reference } = await startPay(ctx.mum);
    await webhook(charge(reference, { amount: 45000000 }));
    const inv = await fresh();
    expect([inv.amountPaid, inv.status]).toEqual([450000, "paid"]);
  });

  it("is a no-op while Paystack says it's still waiting, and records a later success", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    ctx.gateway.override = { status: "ongoing" };
    const wait = await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h);
    expect(wait.body.data.payment.status).toBe("pending");
    ctx.gateway.override = { status: "abandoned" };
    expect((await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h)).body.data.payment.status).toBe("failed");
    ctx.gateway.override = {}; // the parent retried at checkout and it worked
    expect((await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.mum.h)).body.data.payment.status).toBe("paid");
    expect(await Payment.countDocuments()).toBe(1);
  });

  it("someone else can't check or trigger another parent's payment", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    expect((await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.other.h)).status).toBe(404);
    expect((await api().get("/api/finance/online-payments/IH-nope/verify").set(ctx.mum.h)).status).toBe(404);
    expect((await api().get(`/api/finance/online-payments/${reference}/verify`).set(ctx.accountant.h)).status).toBe(200); // finance may
  });

  it("flags rather than books a payment whose amount doesn't match", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await webhook(charge(reference, { amount: 100 })); // ₦1 against a ₦200,000 attempt
    const op = await OnlinePayment.findOne();
    expect([op.status, op.review]).toEqual(["review", "amount_mismatch"]);
    expect(await Payment.countDocuments()).toBe(0);
    expect((await fresh()).amountPaid).toBe(0);
  });

  it("flags money that arrives after the invoice was cancelled", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { status: "cancelled" });
    await webhook(charge(reference));
    expect((await OnlinePayment.findOne()).review).toBe("invoice_cancelled");
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("records, but flags, a payment that lands after the bursar took the same money", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await Invoice.updateOne({ _id: ctx.invoice._id }, { amountPaid: 450000, status: "paid" }); // paid in cash meanwhile
    await webhook(charge(reference));
    const op = await OnlinePayment.findOne();
    expect([op.status, op.review]).toEqual(["paid", "overpaid"]);
    expect(op.reviewNote).toMatch(/₦|NGN 200000\.00 is an overpayment/);
    expect(await Payment.countDocuments()).toBe(1);
  });

  it("retries cleanly if recording fails part-way", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    const spy = vi.spyOn(Payment, "create").mockRejectedValueOnce(new Error("db blip"));
    expect((await webhook(charge(reference))).status).toBe(500); // Paystack will retry
    spy.mockRestore();
    expect((await OnlinePayment.findOne()).status).toBe("pending");
    expect((await webhook(charge(reference))).status).toBe(200);
    expect(await Payment.countDocuments()).toBe(1);
  });
});

describe("when no Paystack key is configured", () => {
  it("online payment is simply off, and signatures are never trusted", async () => {
    vi.resetModules();
    vi.doMock("../config/env.js", () => ({ env: { PAYSTACK_SECRET_KEY: undefined, PAYSTACK_BASE_URL: "https://api.paystack.co", NODE_ENV: "test", LOG_LEVEL: "silent" }, isProd: false }));
    vi.doMock("../config/logger.js", () => ({ logger: { info() {}, warn() {}, error() {} } }));
    const ps = await import("../services/paystack.js");
    expect(ps.isPaystackConfigured()).toBe(false);
    await expect(ps.verifyTransaction("x")).rejects.toMatchObject({ statusCode: 503, message: expect.stringMatching(/isn't set up/) });
    expect(ps.isValidSignature("{}", crypto.createHmac("sha512", "").update("{}").digest("hex"))).toBe(false);
    vi.doUnmock("../config/env.js");
    vi.doUnmock("../config/logger.js");
    vi.resetModules();
  });
});

describe("webhook security", () => {
  it("rejects a missing or wrong signature and records nothing", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    expect((await webhook(charge(reference), "deadbeef")).status).toBe(401);
    const raw = JSON.stringify(charge(reference));
    const tampered = await api().post("/api/webhooks/paystack").set("Content-Type", "application/json").set("x-paystack-signature", sign(raw)).send(raw.replace("200000", "1"));
    expect(tampered.status).toBe(401);
    const unsigned = await api().post("/api/webhooks/paystack").set("Content-Type", "application/json").send(raw);
    expect(unsigned.status).toBe(401);
    expect(await Payment.countDocuments()).toBe(0);
  });

  it("accepts and ignores other events and unknown references", async () => {
    expect((await webhook({ event: "transfer.success", data: {} })).status).toBe(200);
    expect((await webhook(charge("IH-someone-elses"))).status).toBe(200);
    expect(await Payment.countDocuments()).toBe(0);
  });
});

describe("finance view", () => {
  it("lists attempts and flags the ones needing attention, which finance can resolve", async () => {
    const { reference } = await startPay(ctx.mum, 200000);
    await webhook(charge(reference, { amount: 100 }));
    await startPay(ctx.mum, 100000); // still pending

    const all = (await api().get("/api/finance/online-payments").set(ctx.accountant.h)).body.data;
    expect(all.items).toHaveLength(2);
    expect(all.attention).toBe(1);
    const flagged = (await api().get("/api/finance/online-payments?attention=true").set(ctx.accountant.h)).body.data.items;
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toMatchObject({ review: "amount_mismatch", invoice: { number: "INV-0001" }, payer: "Ngozi Eze" });

    expect((await api().post(`/api/finance/online-payments/${flagged[0]._id}/resolve`).set(ctx.accountant.h)).status).toBe(200);
    expect((await api().get("/api/finance/online-payments").set(ctx.accountant.h)).body.data.attention).toBe(0);
  });

  it("parents can't see the finance list or resolve anything", async () => {
    expect((await api().get("/api/finance/online-payments").set(ctx.mum.h)).status).toBe(403);
    expect((await api().post("/api/finance/online-payments/64b000000000000000000000/resolve").set(ctx.mum.h)).status).toBe(403);
  });
});
