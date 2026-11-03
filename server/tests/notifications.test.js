import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import NotificationPreference from "../models/NotificationPreference.js";
import Delivery from "../models/Delivery.js";
import User from "../models/User.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { notify } from "../services/notifications.js";
import { processOutbox } from "../services/outbox.js";
import { resolvePrefs } from "../utils/notificationCategories.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const base = { category: "fees", title: "New invoice INV-1", body: "Please pay", link: "/dashboard/fees" };
const user = (over = {}) => createUser(ROLES.PARENT, over);
const setPrefs = (u, prefs) => NotificationPreference.create({ user: u._id, prefs });

describe("preferences", () => {
  it("falls back to sensible defaults and only stores overrides", () => {
    const p = resolvePrefs({ fees: { email: false } });
    expect(p.fees).toEqual({ inApp: true, email: false, sms: false, whatsapp: false });
    expect(p.attendance).toEqual({ inApp: true, email: true, sms: false, whatsapp: false });
    expect(p.assignments.email).toBe(false); // homework doesn't email by default
    expect(resolvePrefs({ nonsense: { inApp: false }, fees: { inApp: "no" } }).fees.inApp).toBe(true); // junk ignored
  });
});

describe("notify()", () => {
  it("records an in-app notification and queues an email by default", async () => {
    const u = await user({ email: "ngozi@example.com" });
    const res = await notify({ users: [u._id], ...base });
    expect(res).toEqual({ notified: 1, emails: 1, sms: 0, whatsapp: 0 });
    expect(await Notification.countDocuments({ user: u._id, inApp: true })).toBe(1);
    const d = await Delivery.findOne({ user: u._id });
    expect(d).toMatchObject({ channel: "email", status: "pending", to: "ngozi@example.com", subject: "New invoice INV-1" });
  });

  it("respects a person's choices per channel", async () => {
    const quiet = await user({ email: "quiet@example.com" });
    await setPrefs(quiet, { fees: { email: false } });
    const none = await user({ email: "none@example.com" });
    await setPrefs(none, { fees: { inApp: false, email: false } });
    const res = await notify({ users: [quiet._id, none._id], ...base });
    expect(res).toEqual({ notified: 1, emails: 0, sms: 0, whatsapp: 0 });
    expect(await Delivery.countDocuments()).toBe(0);
    expect(await Notification.countDocuments({ user: none._id })).toBe(0);
  });

  it("can email without showing in the app, if that is what someone prefers", async () => {
    const u = await user({ email: "mail-only@example.com" });
    await setPrefs(u, { fees: { inApp: false } });
    await notify({ users: [u._id], ...base });
    expect((await Notification.findOne({ user: u._id })).inApp).toBe(false);
    expect(await Delivery.countDocuments({ channel: "email" })).toBe(1);
  });

  it("sends SMS only to people who opted in and have a usable number", async () => {
    const yes = await user({ email: "yes@example.com", phone: "0803 123 4567" });
    await setPrefs(yes, { fees: { sms: true } });
    const noPhone = await user({ email: "nophone@example.com" });
    await setPrefs(noPhone, { fees: { sms: true } });
    const badPhone = await user({ email: "bad@example.com", phone: "12345" });
    await setPrefs(badPhone, { fees: { sms: true } });
    const optedOut = await user({ email: "out@example.com", phone: "0803 999 9999" }); // never opted in
    const res = await notify({ users: [yes._id, noPhone._id, badPhone._id, optedOut._id], ...base });
    expect(res.sms).toBe(1);
    const sms = await Delivery.findOne({ channel: "sms" });
    expect(sms.to).toBe("2348031234567");
    expect(sms.body).toBe("Ivory Hall International: New invoice INV-1. Please pay"); // school name trimmed to leave room for the message
    expect(sms.user.toString()).toBe(String(yes._id));
  });

  it("signs SMS with the short name from Settings when there is one", async () => {
    const settings = await SchoolSettings.getSettings();
    settings.shortName = "IHIS";
    await settings.save();
    const u = await user({ email: "short@example.com", phone: "08031234567" });
    await setPrefs(u, { fees: { sms: true } });
    await notify({ users: [u._id], ...base });
    expect((await Delivery.findOne({ channel: "sms" })).body).toBe("IHIS: New invoice INV-1. Please pay");
  });

  it("keeps SMS short and uses the supplied text when given", async () => {
    const u = await user({ email: "s@example.com", phone: "08031234567" });
    await setPrefs(u, { fees: { sms: true } });
    await notify({ users: [u._id], ...base, sms: "x".repeat(500) });
    expect((await Delivery.findOne({ channel: "sms" })).body.length).toBeLessThanOrEqual(300);
    await Delivery.deleteMany({});
    await notify({ users: [u._id], ...base, sms: "Short text" });
    expect((await Delivery.findOne({ channel: "sms" })).body).toMatch(/: Short text$/);
  });

  it("skips deactivated accounts and students' auto-generated school addresses", async () => {
    const settings = await SchoolSettings.getSettings();
    const gone = await user({ email: "gone@example.com", isActive: false });
    const student = await createUser(ROLES.STUDENT, { email: `ada.okafor.stu1@${settings.studentEmailDomain}` });
    const res = await notify({ users: [gone._id, student._id], ...base });
    expect(res.emails).toBe(0); // the student still gets the in-app one
    expect(await Notification.countDocuments({ user: student._id })).toBe(1);
    expect(await Notification.countDocuments({ user: gone._id })).toBe(0);
  });

  it("never notifies the same person twice for the same event", async () => {
    const a = await user({ email: "a@example.com" });
    const b = await user({ email: "b@example.com" });
    const first = await notify({ users: [a._id], ...base, dedupeKey: "invoice:1" });
    const second = await notify({ users: [a._id, b._id], ...base, dedupeKey: "invoice:1" });
    expect(first.notified).toBe(1);
    expect(second.notified).toBe(1); // only b is new
    expect(await Notification.countDocuments()).toBe(2);
    expect(await Delivery.countDocuments()).toBe(2); // one email each, none repeated for a
    await notify({ users: [a._id], ...base, dedupeKey: "invoice:2" });
    expect(await Notification.countDocuments({ user: a._id })).toBe(2); // a different event is fine
  });

  it("handles an empty or duplicated audience", async () => {
    const u = await user({ email: "u@example.com" });
    expect(await notify({ users: [], ...base })).toEqual({ notified: 0, emails: 0, sms: 0, whatsapp: 0 });
    expect((await notify({ users: [u._id, String(u._id), u._id], ...base })).notified).toBe(1);
  });
});

describe("outbox worker", () => {
  const queue = async (n = 1, over = {}) => {
    const u = await user({ email: `q${Math.random()}@example.com` });
    const note = await Notification.create({ user: u._id, category: "fees", title: "t", body: "b" });
    return Delivery.insertMany(Array.from({ length: n }, () => ({ notification: note._id, user: u._id, channel: "email", to: u.email, firstName: "Ngozi", subject: "t", body: "b", ...over })));
  };
  const channels = (email) => ({ email, sms: async () => ({ status: "sent" }) });

  it("sends queued messages and marks them sent", async () => {
    await queue(3);
    const send = vi.fn(async () => ({ status: "sent" }));
    expect(await processOutbox({ channels: channels(send) })).toMatchObject({ sent: 3 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(await Delivery.countDocuments({ status: "sent" })).toBe(3);
    expect(await processOutbox({ channels: channels(send) })).toMatchObject({ sent: 0 }); // nothing left
  });

  it("marks messages 'skipped' (not failed) when no provider is configured", async () => {
    await queue(1);
    expect(await processOutbox({ channels: channels(async () => ({ status: "skipped" })) })).toMatchObject({ skipped: 1, retried: 0 });
    expect((await Delivery.findOne()).status).toBe("skipped");
  });

  it("retries failures with growing delays, then gives up", async () => {
    await queue(1);
    const fail = vi.fn(async () => ({ status: "failed", error: "provider down" }));
    const t0 = new Date(Date.now() + 3_600_000); // a moment after the delivery was queued, whatever today is
    const run = (at) => processOutbox({ now: at, channels: channels(fail) });

    expect(await run(t0)).toMatchObject({ retried: 1 });
    let d = await Delivery.findOne();
    expect([d.status, d.attempts, d.lastError]).toEqual(["pending", 1, "provider down"]);
    expect(d.nextAttemptAt.getTime() - t0.getTime()).toBe(60_000); // 1 minute

    expect(await run(new Date(t0.getTime() + 30_000))).toMatchObject({ sent: 0, retried: 0 }); // too early
    expect(fail).toHaveBeenCalledTimes(1);

    const t1 = new Date(t0.getTime() + 61_000);
    await run(t1);
    d = await Delivery.findOne();
    expect(d.nextAttemptAt.getTime() - t1.getTime()).toBe(5 * 60_000); // 5 minutes
    const t2 = new Date(t1.getTime() + 5 * 60_000 + 1000);
    await run(t2);
    d = await Delivery.findOne();
    expect(d.nextAttemptAt.getTime() - t2.getTime()).toBe(30 * 60_000); // 30 minutes
    const t3 = new Date(t2.getTime() + 30 * 60_000 + 1000);
    expect(await run(t3)).toMatchObject({ failed: 1 });
    d = await Delivery.findOne();
    expect([d.status, d.attempts]).toEqual(["failed", 4]);
  });

  it("succeeds on a later attempt", async () => {
    await queue(1);
    const flaky = vi.fn().mockResolvedValueOnce({ status: "failed", error: "timeout" }).mockResolvedValueOnce({ status: "sent" });
    const t0 = new Date();
    await processOutbox({ now: t0, channels: channels(flaky) });
    await processOutbox({ now: new Date(t0.getTime() + 61_000), channels: channels(flaky) });
    expect(await Delivery.findOne()).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("doesn't retry errors a retry can't fix", async () => {
    await queue(1);
    const send = vi.fn(async () => ({ status: "failed", error: "Invalid number", retry: false }));
    expect(await processOutbox({ channels: channels(send) })).toMatchObject({ failed: 1, retried: 0 });
    expect((await Delivery.findOne()).attempts).toBe(1);
  });

  it("treats a thrown error as a failed attempt rather than crashing the worker", async () => {
    await queue(2);
    const boom = vi.fn().mockRejectedValueOnce(new Error("socket hang up")).mockResolvedValueOnce({ status: "sent" });
    expect(await processOutbox({ channels: channels(boom) })).toMatchObject({ retried: 1, sent: 1 });
  });

  it("sends each message exactly once even if two workers run at the same time", async () => {
    await queue(20);
    const send = vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); return { status: "sent" }; });
    const [a, b] = await Promise.all([processOutbox({ channels: channels(send) }), processOutbox({ channels: channels(send) })]);
    expect(send).toHaveBeenCalledTimes(20);
    expect(a.sent + b.sent).toBe(20);
  });

  it("recovers a message whose worker died mid-send", async () => {
    await queue(1, { status: "processing", processingAt: new Date(Date.now() - 10 * 60_000), attempts: 1 });
    const send = vi.fn(async () => ({ status: "sent" }));
    expect(await processOutbox({ channels: channels(send) })).toMatchObject({ sent: 1 });
  });
});

describe("notifications API", () => {
  let me, other, h;
  beforeEach(async () => {
    me = await user({ email: "me@example.com" });
    other = await user({ email: "other@example.com" });
    h = bearer((await loginAs(me)).token);
    await notify({ users: [me._id, other._id], ...base, title: "First", dedupeKey: "e1" });
    await notify({ users: [me._id], ...base, title: "Second", dedupeKey: "e2" });
  });

  it("lists only my in-app notifications, newest first, with an unread count", async () => {
    const res = await api().get("/api/notifications").set(h);
    expect(res.body.data.items.map((n) => n.title)).toEqual(["Second", "First"]);
    expect(res.body.data.unread).toBe(2);
    expect(res.body.data.items[0]).toMatchObject({ read: false, link: "/dashboard/fees", category: "fees" });
    expect((await api().get("/api/notifications/unread-count").set(h)).body.data.unread).toBe(2);
    expect((await api().get("/api/notifications")).status).toBe(401);
  });

  it("marks one or all as read, and only mine", async () => {
    const [second] = (await api().get("/api/notifications").set(h)).body.data.items;
    const res = await api().post(`/api/notifications/${second._id}/read`).set(h);
    expect(res.body.data.unread).toBe(1);
    expect((await api().get("/api/notifications?unread=true").set(h)).body.data.items.map((n) => n.title)).toEqual(["First"]);

    const theirs = await Notification.findOne({ user: other._id });
    expect((await api().post(`/api/notifications/${theirs._id}/read`).set(h)).status).toBe(404);
    expect((await Notification.findById(theirs._id)).readAt).toBeNull();

    expect((await api().post("/api/notifications/read-all").set(h)).body.data.unread).toBe(0);
    expect((await Notification.findOne({ user: other._id })).readAt).toBeNull(); // not touched
  });

  it("pages through older notifications", async () => {
    for (let i = 0; i < 4; i++) await notify({ users: [me._id], ...base, title: `Extra ${i}`, dedupeKey: `x${i}` });
    const page1 = await api().get("/api/notifications?limit=3").set(h);
    expect(page1.body.data.items).toHaveLength(3);
    expect(page1.body.data.hasMore).toBe(true);
    const before = page1.body.data.items.at(-1).createdAt;
    const page2 = await api().get(`/api/notifications?limit=10&before=${encodeURIComponent(before)}`).set(h);
    expect(page2.body.data.items.every((n) => !page1.body.data.items.some((p) => p._id === n._id))).toBe(true);
    expect(page2.body.data.hasMore).toBe(false);
  });

  it("shows and saves preferences, and validates the phone number", async () => {
    const view = (await api().get("/api/notifications/preferences").set(h)).body.data;
    expect(view.categories.find((c) => c.id === "fees").channels).toEqual({ inApp: true, email: true, sms: false, whatsapp: false });
    expect(view).toMatchObject({ phone: "", phoneUsable: false, smsAvailable: false });

    const bad = await api().patch("/api/notifications/preferences").set(h).send({ phone: "12345" });
    expect(bad.status).toBe(400);
    const saved = await api().patch("/api/notifications/preferences").set(h).send({ phone: "0803 123 4567", preferences: { fees: { sms: true, email: false }, nonsense: { sms: true } } });
    expect(saved.status).toBe(200);
    expect(saved.body.data.phoneUsable).toBe(true);
    expect(saved.body.data.categories.find((c) => c.id === "fees").channels).toEqual({ inApp: true, email: false, sms: true, whatsapp: false });
    expect((await User.findById(me._id)).phone).toBe("0803 123 4567");

    // and those choices now drive delivery
    await Delivery.deleteMany({});
    await notify({ users: [me._id], ...base, dedupeKey: "after-prefs" });
    expect((await Delivery.find()).map((d) => d.channel)).toEqual(["sms"]);
  });

  it("keeps one person's preferences separate from another's", async () => {
    await api().patch("/api/notifications/preferences").set(h).send({ preferences: { fees: { inApp: false } } });
    const otherH = bearer((await loginAs(other)).token);
    const view = (await api().get("/api/notifications/preferences").set(otherH)).body.data;
    expect(view.categories.find((c) => c.id === "fees").channels.inApp).toBe(true);
  });
});

afterEach(() => vi.restoreAllMocks());
void mongoose;
