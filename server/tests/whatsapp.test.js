import crypto from "node:crypto";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Delivery from "../models/Delivery.js";
import Notification from "../models/Notification.js";
import NotificationPreference from "../models/NotificationPreference.js";
import User from "../models/User.js";
import { notify } from "../services/notifications.js";
import { processOutbox } from "../services/outbox.js";
import { param, sendWhatsapp } from "../services/whatsapp.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const SECRET = process.env.WHATSAPP_APP_SECRET;
let fetchMock, calls, mum, h;
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
const prefs = (body) => api().patch("/api/notifications/preferences").set(h).send(body);
const optIn = (extra = {}) => prefs({ whatsappConsent: true, preferences: { attendance: { whatsapp: true } }, ...extra });
const signed = (payload) => { const raw = JSON.stringify(payload); return api().post("/api/webhooks/whatsapp").set("content-type", "application/json").set("x-hub-signature-256", `sha256=${crypto.createHmac("sha256", SECRET).update(raw).digest("hex")}`).send(raw); };

beforeEach(async () => {
  calls = [];
  fetchMock = vi.fn(async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers }); return reply(200, { messages: [{ id: `wamid.${calls.length}` }] }); });
  vi.stubGlobal("fetch", fetchMock);
  mum = await createUser(ROLES.PARENT, { phone: "0803 555 0101", firstName: "Ngozi" });
  h = bearer((await loginAs(mum)).token);
});
afterEach(() => vi.unstubAllGlobals());

describe("the message itself", () => {
  it("is sent as the school's approved template with clean fill-ins", async () => {
    const r = await sendWhatsapp({ to: "2348035550101", title: "Ada was marked absent\nyesterday", body: "Line one\n\nLine two\twith   tab " + "x".repeat(900), schoolName: "Ivory Hall" });
    expect(r).toEqual({ status: "sent", providerId: "wamid.1" });
    const c = calls[0];
    expect(c.url).toBe("https://graph.facebook.com/v21.0/1234567890/messages");
    expect(c.headers.authorization).toBe("Bearer test-whatsapp-token");
    expect(c.body).toMatchObject({ messaging_product: "whatsapp", to: "2348035550101", type: "template", template: { name: "school_update", language: { code: "en" } } });
    const [t, b, s] = c.body.template.components[0].parameters.map((p) => p.text);
    expect(t).toBe("Ada was marked absent yesterday");
    expect(b).not.toMatch(/[\n\t]/);
    expect(b.length).toBeLessThanOrEqual(700);
    expect(b.endsWith("…")).toBe(true);
    expect(s).toBe("Ivory Hall");
  });
  it("never sends line breaks, tabs or empty fill-ins (Meta rejects them)", () => {
    expect(param("a\r\nb\tc", 50)).toBe("a b c");
    expect(param("a        b", 50)).toBe("a b");
    expect(param("", 10)).toBe("-");
    expect(param(null, 10)).toBe("-");
  });
  it("retries server faults and rate limits, but not a number that isn't on WhatsApp", async () => {
    for (const [status, code, retry] of [[500, undefined, true], [429, undefined, true], [400, 130429, true], [400, 131026, false], [401, 190, false], [400, 132001, false]]) {
      fetchMock.mockResolvedValueOnce(reply(status, { error: { code, message: "nope" } }));
      const r = await sendWhatsapp({ to: "2348035550101", title: "t", body: "b", schoolName: "S" });
      expect(r.status).toBe("failed");
      expect(r.retry, `${status}/${code}`).toBe(retry);
    }
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect((await sendWhatsapp({ to: "2348035550101", title: "t", body: "b", schoolName: "S" })).error).toMatch(/timed out/);
  });
});

describe("consent", () => {
  it("is off by default, and a topic can't be switched on without agreeing first", async () => {
    const view = (await api().get("/api/notifications/preferences").set(h)).body.data;
    expect(view.whatsappConsent).toBe(false);
    expect(view.whatsappAvailable).toBe(true);
    expect(view.categories.every((c) => c.channels.whatsapp === false)).toBe(true);
    const res = await prefs({ preferences: { attendance: { whatsapp: true } } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/agree to WhatsApp messages first/);
  });

  it("is given explicitly, tied to the person's number, and can be given and topics chosen in one go", async () => {
    const res = await optIn();
    expect(res.status).toBe(200);
    expect(res.body.data.whatsappConsent).toBe(true);
    expect(res.body.data.categories.find((c) => c.id === "attendance").channels.whatsapp).toBe(true);
    expect(res.body.data.categories.find((c) => c.id === "fees").channels.whatsapp).toBe(false);
    const saved = await NotificationPreference.findOne({ user: mum._id });
    expect(saved.whatsapp.number).toBe("2348035550101");
    expect(saved.whatsapp.consentAt).toBeTruthy();
  });

  it("needs a usable phone number", async () => {
    await User.updateOne({ _id: mum._id }, { $unset: { phone: 1 } });
    const res = await prefs({ whatsappConsent: true });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Add your mobile number first/);
  });

  it("is withdrawn in one tap, turning every topic off, and can be given again later", async () => {
    await optIn();
    await prefs({ preferences: { fees: { whatsapp: true } } });
    const off = await prefs({ whatsappConsent: false });
    expect(off.body.data.whatsappConsent).toBe(false);
    expect(off.body.data.categories.every((c) => c.channels.whatsapp === false)).toBe(true);
    expect((await prefs({ preferences: { fees: { whatsapp: true } } })).status).toBe(400);
    const again = await optIn();
    expect(again.status).toBe(200);
    expect(again.body.data.whatsappConsent).toBe(true);
  });

  it("follows the person if they change their number", async () => {
    await optIn();
    await prefs({ phone: "0805 555 0202" });
    expect((await NotificationPreference.findOne({ user: mum._id })).whatsapp.number).toBe("2348055550202");
  });
});

describe("who actually gets a WhatsApp message", () => {
  const tell = () => notify({ users: [mum._id], category: "attendance", title: "Ada was marked absent", body: "Ada missed registration today.", dedupeKey: `t:${Date.now()}` });

  it("only people who agreed, picked the topic, and have a number", async () => {
    expect((await tell()).whatsapp).toBe(0); // never agreed
    await optIn();
    const r = await tell();
    expect(r.whatsapp).toBe(1);
    const d = await Delivery.findOne({ channel: "whatsapp" });
    expect(d).toMatchObject({ to: "2348035550101", subject: "Ada was marked absent", body: "Ada missed registration today.", status: "pending" });
    // a different topic they didn't choose
    expect((await notify({ users: [mum._id], category: "fees", title: "Invoice", body: "x", dedupeKey: "f1" })).whatsapp).toBe(0);
    // withdrawn: nothing more
    await prefs({ whatsappConsent: false });
    expect((await notify({ users: [mum._id], category: "attendance", title: "Again", body: "x", dedupeKey: "a2" })).whatsapp).toBe(0);
  });

  it("sends through the outbox, records the message id, and gives up on a number that isn't on WhatsApp", async () => {
    await optIn(); await tell();
    expect(await processOutbox()).toMatchObject({ sent: 1 });
    expect(calls).toHaveLength(1);
    expect((await Delivery.findOne({ channel: "whatsapp" })).providerId).toBe("wamid.1");

    await tell();
    await Delivery.updateMany({ status: "pending" }, { $set: { nextAttemptAt: new Date(0) } });
    fetchMock.mockResolvedValueOnce(reply(400, { error: { code: 131026, message: "Message undeliverable" } }));
    expect(await processOutbox()).toMatchObject({ failed: 1, retried: 0 });
  });

  it("does not disturb in-app, email or SMS", async () => {
    await optIn();
    const r = await tell();
    expect(r.notified).toBe(1);
    expect(await Notification.countDocuments({ user: mum._id, inApp: true })).toBe(1);
  });
});

describe("what Meta tells us", () => {
  it("confirms the webhook address only with the right token", async () => {
    const ok = await api().get("/api/webhooks/whatsapp").query({ "hub.mode": "subscribe", "hub.verify_token": "test-verify-token", "hub.challenge": "12345" });
    expect([ok.status, ok.text]).toEqual([200, "12345"]);
    expect((await api().get("/api/webhooks/whatsapp").query({ "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "1" })).status).toBe(403);
    expect((await api().get("/api/webhooks/whatsapp")).status).toBe(403);
  });

  it("refuses anything not signed by Meta", async () => {
    const body = JSON.stringify({ entry: [] });
    expect((await api().post("/api/webhooks/whatsapp").set("content-type", "application/json").send(body)).status).toBe(401);
    expect((await api().post("/api/webhooks/whatsapp").set("content-type", "application/json").set("x-hub-signature-256", "sha256=" + "0".repeat(64)).send(body)).status).toBe(401);
    expect((await api().post("/api/webhooks/whatsapp").set("content-type", "application/json").set("x-hub-signature-256", "sha256=bad").send(body)).status).toBe(401);
  });

  it("records delivered, read and failed receipts against the right message", async () => {
    await optIn();
    await notify({ users: [mum._id], category: "attendance", title: "x", body: "y", dedupeKey: "r1" });
    await processOutbox();
    const wrap = (s) => ({ entry: [{ changes: [{ value: { statuses: [s] } }] }] });
    expect((await signed(wrap({ id: "wamid.1", status: "delivered", timestamp: "1700000000" }))).status).toBe(200);
    expect((await Delivery.findOne({ providerId: "wamid.1" })).deliveredAt.toISOString()).toBe("2023-11-14T22:13:20.000Z");
    await signed(wrap({ id: "wamid.1", status: "read", timestamp: "1700000100" }));
    expect((await Delivery.findOne({ providerId: "wamid.1" })).readAt).toBeTruthy();
    await signed(wrap({ id: "wamid.1", status: "failed", errors: [{ code: 131026, message: "Undeliverable" }] }));
    const d = await Delivery.findOne({ providerId: "wamid.1" });
    expect([d.status, d.lastError]).toEqual(["failed", "Undeliverable (code 131026)"]);
    expect((await signed(wrap({ id: "wamid.unknown", status: "read" }))).status).toBe(200); // a stranger's receipt is just acknowledged
  });

  it("treats a STOP reply as withdrawing consent, and confirms", async () => {
    await optIn();
    const reply1 = (text) => ({ entry: [{ changes: [{ value: { messages: [{ from: "2348035550101", type: "text", text: { body: text } }] } }] }] });
    await signed(reply1("Thanks, see you tomorrow"));
    expect((await NotificationPreference.findOne({ user: mum._id })).whatsapp.optedOutAt).toBeUndefined(); // ordinary replies change nothing
    calls.length = 0;
    expect((await signed(reply1(" STOP "))).status).toBe(200);
    const saved = await NotificationPreference.findOne({ user: mum._id });
    expect(saved.whatsapp.optedOutAt).toBeTruthy();
    expect(saved.prefs.attendance.whatsapp).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ type: "text", to: "2348035550101" });
    expect(calls[0].body.text.body).toMatch(/won't get WhatsApp messages/);
    expect((await api().get("/api/notifications/preferences").set(h)).body.data.whatsappConsent).toBe(false);
  });
});
