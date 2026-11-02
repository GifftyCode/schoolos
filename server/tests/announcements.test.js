import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Announcement from "../models/Announcement.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const inbox = (u) => Notification.find({ user: u.user._id, category: "announcements" });
const send = (body, h = ctx.admin.h) => api().post("/api/announcements").set(h).send({ title: "Sports Day moved", body: "It is now on Friday.\n\nBring water.", ...body });
const feed = async (u, qs = "") => (await api().get(`/api/announcements${qs}`).set(u.h)).body.data.items.map((a) => a.title);

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [] });
  await settings.save();
  const year = settings.academicYears[0];

  const admin = await as(ROLES.ADMIN);
  const ade = await as(ROLES.TEACHER);
  const staff = await Staff.create({ user: ade.user._id, staffId: "STF-1" });
  const other = await as(ROLES.TEACHER);
  await Staff.create({ user: other.user._id, staffId: "STF-2" });
  const mk = (name, teacher) => Class.create({ name, yearGroup: name, academicYearId: year._id, academicYearLabel: year.label, classTeacher: teacher });
  const y7 = await mk("Year 7", staff._id);
  const y8 = await mk("Year 8", null);
  const mum7 = await as(ROLES.PARENT, { email: "m7@example.com" });
  const mum8 = await as(ROLES.PARENT, { email: "m8@example.com" });
  const kid = async (n, klass, parent) => {
    const user = await createUser(ROLES.STUDENT, { email: `k${n}@students.school.local` });
    await Student.create({ user: user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "male", class: klass._id, yearGroup: klass.name, guardians: [{ parent: parent.user._id }] });
    return { user, h: bearer((await loginAs(user)).token) };
  };
  const kid7 = await kid(1, y7, mum7);
  const kid8 = await kid(2, y8, mum8);
  const accountant = await as(ROLES.ACCOUNTANT);
  ctx = { admin, ade, other, y7, y8, mum7, mum8, kid7, kid8, accountant };
});

describe("sending to everyone", () => {
  it("only leaders may write, send or see drafts", async () => {
    for (const u of [ctx.ade, ctx.mum7, ctx.kid7, ctx.accountant]) {
      expect((await send({}, u.h)).status).toBe(403);
    }
    expect((await api().post("/api/announcements").send({})).status).toBe(401);
  });

  it("a draft is saved quietly and visible only to leaders", async () => {
    const res = await send({});
    expect(res.status).toBe(201);
    expect(res.body.data.announcement.status).toBe("draft");
    expect(await Notification.countDocuments()).toBe(0);
    expect(await feed(ctx.admin)).toEqual(["Sports Day moved"]);
    expect(await feed(ctx.mum7)).toEqual([]);
    const id = res.body.data.announcement._id;
    expect((await api().get(`/api/announcements/${id}`).set(ctx.mum7.h)).status).toBe(404);
  });

  it("publishing tells every active person once, through their preferences", async () => {
    const res = await send({ publish: true });
    expect(res.status).toBe(201);
    const a = res.body.data.announcement;
    expect(a.status).toBe("published");
    for (const u of [ctx.mum7, ctx.mum8, ctx.kid7, ctx.kid8, ctx.ade, ctx.admin, ctx.accountant]) {
      const [n] = await inbox(u);
      expect(n.title).toBe("Sports Day moved");
      expect(n.link).toBe("/dashboard/announcements");
    }
    expect(a.delivery.audience).toBe(8); // 7 above + the other teacher
    expect(a.delivery.inApp).toBe(8);
    expect(a.delivery.emails).toBe(6); // students' school addresses have no mailbox
    // visible in everyone's feed
    expect(await feed(ctx.mum7)).toEqual(["Sports Day moved"]);
  });

  it("can't be sent twice", async () => {
    const id = (await send({})).body.data.announcement._id;
    expect((await api().post(`/api/announcements/${id}/publish`).set(ctx.admin.h)).status).toBe(200);
    const again = await api().post(`/api/announcements/${id}/publish`).set(ctx.admin.h);
    expect(again.status).toBe(409);
    expect(await Notification.countDocuments({ user: ctx.mum7.user._id })).toBe(1);
  });

  it("two simultaneous sends still tell people once", async () => {
    const id = (await send({})).body.data.announcement._id;
    const results = await Promise.all([1, 2, 3].map(() => api().post(`/api/announcements/${id}/publish`).set(ctx.admin.h)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await Notification.countDocuments({ user: ctx.mum7.user._id })).toBe(1);
  });

  it("respects a person who switched email off but keeps the in-app notice", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.mum7.h).send({ preferences: { announcements: { email: false } } });
    await send({ publish: true });
    expect(await inbox(ctx.mum7)).toHaveLength(1);
    expect(await Delivery.countDocuments({ user: ctx.mum7.user._id })).toBe(0);
    expect(await Delivery.countDocuments({ user: ctx.mum8.user._id })).toBe(1);
  });

  it("marks urgent notices clearly, including in the text message", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.mum7.h).send({ preferences: { announcements: { sms: true } }, phone: "08031234567" });
    await send({ title: "School closed tomorrow", body: "Flooding on the access road.", priority: "urgent", publish: true });
    const [n] = await inbox(ctx.mum7);
    expect(n.title).toBe("Urgent: School closed tomorrow");
    const sms = await Delivery.findOne({ user: ctx.mum7.user._id, channel: "sms" });
    expect(sms.body).toMatch(/URGENT: School closed tomorrow\. Flooding/);
  });
});

describe("targeting", () => {
  it("class targeting reaches that class's students, parents and teachers only", async () => {
    const res = await send({ classes: [String(ctx.y7._id)], publish: true });
    for (const u of [ctx.kid7, ctx.mum7, ctx.ade]) expect(await inbox(u)).toHaveLength(1);
    for (const u of [ctx.kid8, ctx.mum8, ctx.other, ctx.accountant, ctx.admin]) expect(await inbox(u)).toHaveLength(0);
    expect(res.body.data.announcement.delivery.audience).toBe(3);
    expect(await feed(ctx.mum7)).toEqual(["Sports Day moved"]);
    expect(await feed(ctx.mum8)).toEqual([]);
  });

  it("role and class together mean both", async () => {
    await send({ classes: [String(ctx.y7._id)], audienceRoles: [ROLES.PARENT], publish: true });
    expect(await inbox(ctx.mum7)).toHaveLength(1);
    expect(await inbox(ctx.kid7)).toHaveLength(0);
    expect(await inbox(ctx.ade)).toHaveLength(0);
  });

  it("role targeting reaches that role everywhere, and leaders only when named", async () => {
    await send({ audienceRoles: [ROLES.PARENT], publish: true });
    expect(await inbox(ctx.mum7)).toHaveLength(1);
    expect(await inbox(ctx.mum8)).toHaveLength(1);
    expect(await inbox(ctx.kid7)).toHaveLength(0);
    expect(await inbox(ctx.admin)).toHaveLength(0);
    // leaders can still read it in the feed
    expect(await feed(ctx.admin)).toEqual(["Sports Day moved"]);
    expect(await feed(ctx.kid7)).toEqual([]);

    await send({ title: "Staff briefing", classes: [String(ctx.y7._id)], audienceRoles: [ROLES.ADMIN, ROLES.TEACHER], publish: true });
    expect(await inbox(ctx.admin)).toHaveLength(1);
    expect(await inbox(ctx.ade)).toHaveLength(1);
    expect(await inbox(ctx.other)).toHaveLength(0);
  });

  it("skips deactivated accounts", async () => {
    ctx.mum8.user.isActive = false;
    await ctx.mum8.user.save();
    const res = await send({ audienceRoles: [ROLES.PARENT], publish: true });
    expect(await inbox(ctx.mum8)).toHaveLength(0);
    expect(res.body.data.announcement.delivery.audience).toBe(1);
  });

  it("previews who it will reach, by role", async () => {
    const pv = await api().post("/api/announcements/audience-preview").set(ctx.admin.h).send({ classes: [String(ctx.y7._id)] });
    expect(pv.body.data).toEqual({ total: 3, byRole: { student: 1, parent: 1, teacher: 1 } });
    const all = await api().post("/api/announcements/audience-preview").set(ctx.admin.h).send({});
    expect(all.body.data.total).toBe(8);
    expect((await api().post("/api/announcements/audience-preview").set(ctx.mum7.h).send({})).status).toBe(403);
  });

  it("rejects a class that doesn't exist and a malformed audience", async () => {
    expect((await send({ classes: ["64b000000000000000000000"] })).status).toBe(400);
    expect((await send({ classes: ["nope"] })).status).toBe(400);
    expect((await send({ audienceRoles: ["wizard"] })).status).toBe(400);
  });
});

describe("the feed", () => {
  it("is newest first, hides expired items from readers, and paginates", async () => {
    await send({ title: "One", publish: true });
    await send({ title: "Two", publish: true });
    const gone = (await send({ title: "Short-lived", publish: true })).body.data.announcement._id;
    await Announcement.updateOne({ _id: gone }, { expiresAt: new Date(Date.now() - 1000) });
    expect(await feed(ctx.mum7)).toEqual(["Two", "One"]);
    expect(await feed(ctx.admin, "?status=published")).toEqual(["Short-lived", "Two", "One"]); // leaders still see it
    const page = (await api().get("/api/announcements?limit=1").set(ctx.mum7.h)).body.data;
    expect(page.items.map((a) => a.title)).toEqual(["Two"]);
    expect(page.hasMore).toBe(true);
    const next = (await api().get(`/api/announcements?limit=1&before=${encodeURIComponent(page.items[0].sortAt)}`).set(ctx.mum7.h)).body.data;
    expect(next.items.map((a) => a.title)).toEqual(["One"]);
    expect(next.hasMore).toBe(false);
  });

  it("readers never see delivery figures; leaders see how many have read it", async () => {
    const id = (await send({ publish: true })).body.data.announcement._id;
    const reader = (await api().get(`/api/announcements/${id}`).set(ctx.mum7.h)).body.data.announcement;
    expect(reader.delivery).toBeUndefined();
    expect(reader.readCount).toBeUndefined();
    const [n] = await inbox(ctx.mum7);
    await api().post(`/api/notifications/${n._id}/read`).set(ctx.mum7.h);
    const manager = (await api().get(`/api/announcements/${id}`).set(ctx.admin.h)).body.data.announcement;
    expect(manager.readCount).toBe(1);
    expect(manager.delivery.audience).toBe(8);
  });

  it("a class-targeted notice is simply not found for someone outside the class", async () => {
    const id = (await send({ classes: [String(ctx.y7._id)], publish: true })).body.data.announcement._id;
    expect((await api().get(`/api/announcements/${id}`).set(ctx.mum8.h)).status).toBe(404);
    expect((await api().get(`/api/announcements/${id}`).set(ctx.mum7.h)).status).toBe(200);
  });

  it("an archived notice disappears from readers' feeds", async () => {
    const id = (await send({ publish: true })).body.data.announcement._id;
    expect((await api().post(`/api/announcements/${id}/archive`).set(ctx.admin.h)).status).toBe(200);
    expect(await feed(ctx.mum7)).toEqual([]);
    expect((await api().get(`/api/announcements/${id}`).set(ctx.mum7.h)).status).toBe(404);
    expect(await feed(ctx.admin, "?status=archived")).toEqual(["Sports Day moved"]);
  });
});

describe("editing", () => {
  it("drafts are fully editable, including the audience, and can be deleted", async () => {
    const id = (await send({})).body.data.announcement._id;
    const upd = await api().patch(`/api/announcements/${id}`).set(ctx.admin.h).send({ title: "New title", classes: [String(ctx.y8._id)] });
    expect(upd.status).toBe(200);
    expect(upd.body.data.announcement.classes).toEqual([String(ctx.y8._id)]);
    expect((await api().delete(`/api/announcements/${id}`).set(ctx.admin.h)).status).toBe(200);
    expect(await Announcement.countDocuments()).toBe(0);
  });

  it("a sent notice can have its wording fixed but not its audience, and can't be deleted", async () => {
    const id = (await send({ publish: true })).body.data.announcement._id;
    const fix = await api().patch(`/api/announcements/${id}`).set(ctx.admin.h).send({ body: "Corrected text." });
    expect(fix.status).toBe(200);
    expect(fix.body.data.announcement.body).toBe("Corrected text.");
    expect(await Notification.countDocuments({ user: ctx.mum7.user._id })).toBe(1); // no second notification
    expect((await api().patch(`/api/announcements/${id}`).set(ctx.admin.h).send({ audienceRoles: ["parent"] })).status).toBe(409);
    expect((await api().patch(`/api/announcements/${id}`).set(ctx.admin.h).send({ classes: [] })).status).toBe(409);
    expect((await api().delete(`/api/announcements/${id}`).set(ctx.admin.h)).status).toBe(409);
  });

  it("an expiry in the past is refused", async () => {
    expect((await send({ expiresAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
  });

  it("a withdrawn notice can't be edited or re-sent", async () => {
    const id = (await send({ publish: true })).body.data.announcement._id;
    await api().post(`/api/announcements/${id}/archive`).set(ctx.admin.h);
    expect((await api().patch(`/api/announcements/${id}`).set(ctx.admin.h).send({ title: "x" })).status).toBe(409);
    expect((await api().post(`/api/announcements/${id}/publish`).set(ctx.admin.h)).status).toBe(409);
    expect((await api().post(`/api/announcements/${id}/archive`).set(ctx.admin.h)).status).toBe(409);
  });

  it("unknown ids are not found rather than errors", async () => {
    expect((await api().get("/api/announcements/not-an-id").set(ctx.admin.h)).status).toBe(404);
    expect((await api().post("/api/announcements/64b000000000000000000000/publish").set(ctx.admin.h)).status).toBe(404);
  });
});
