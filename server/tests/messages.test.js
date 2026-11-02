import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const id = (u) => String(u.user._id);
const start = (from, to, studentId, body = "Hello, how is Ada doing?") =>
  api().post("/api/messages/conversations").set(from.h).send({ studentId: String(studentId), recipientId: id(to), body });
const inbox = (u) => Notification.find({ user: u.user._id, category: "messages" }).sort({ createdAt: 1 });

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [] });
  await settings.save();
  const year = settings.academicYears[0];

  const tutor = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Tutor" });
  const maths = await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Maths" });
  const stranger = await as(ROLES.TEACHER, { firstName: "Chika", lastName: "Other" });
  const staffOf = (u, n) => Staff.create({ user: u.user._id, staffId: `STF-${n}` });
  const [sTutor, sMaths, sStranger] = [await staffOf(tutor, 1), await staffOf(maths, 2), await staffOf(stranger, 3)];
  const mth = await Subject.create({ name: "Mathematics", code: "MTH" });
  const y7 = await Class.create({ name: "Year 7", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sTutor._id, subjects: [{ subject: mth._id, teacher: sMaths._id }] });
  const y8 = await Class.create({ name: "Year 8", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sStranger._id });

  const mum = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze" });
  const dad = await as(ROLES.PARENT, { firstName: "Emeka", lastName: "Eze" });
  const other = await as(ROLES.PARENT, { firstName: "Zed", lastName: "Parent" });
  const kid = async (n, klass, guardians) => {
    const user = await createUser(ROLES.STUDENT, { firstName: n === 1 ? "Ada" : "Zain", email: `k${n}@students.school.local` });
    const doc = await Student.create({ user: user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", class: klass._id, yearGroup: klass.name, guardians: guardians.map((g) => ({ parent: g.user._id })) });
    return { user, doc, h: bearer((await loginAs(user)).token) };
  };
  const ada = await kid(1, y7, [mum, dad]);
  const zain = await kid(2, y8, [other]);
  const admin = await as(ROLES.ADMIN, { firstName: "Head", lastName: "Teacher" });
  const accountant = await as(ROLES.ACCOUNTANT);
  ctx = { tutor, maths, stranger, mum, dad, other, ada, zain, admin, accountant };
});

describe("who can start a conversation", () => {
  it("a parent can message their child's class teacher and subject teacher", async () => {
    for (const t of [ctx.tutor, ctx.maths]) {
      const res = await start(ctx.mum, t, ctx.ada.doc._id);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.data.conversation.with.name).toBe(`${t.user.firstName} ${t.user.lastName}`);
      expect(res.body.data.conversation.student.name).toMatch(/Ada/);
    }
  });

  it("a teacher can message a guardian of a student they teach", async () => {
    expect((await start(ctx.maths, ctx.dad, ctx.ada.doc._id, "Ada did well today")).status).toBe(201);
  });

  it("a parent can't message a teacher who doesn't teach their child, or another family's child", async () => {
    expect((await start(ctx.mum, ctx.stranger, ctx.ada.doc._id)).status).toBe(403);
    expect((await start(ctx.mum, ctx.tutor, ctx.zain.doc._id)).status).toBe(403); // not their child
    expect((await start(ctx.other, ctx.tutor, ctx.ada.doc._id)).status).toBe(403); // not Ada's guardian
  });

  it("a teacher can't message a family whose child they don't teach", async () => {
    expect((await start(ctx.stranger, ctx.mum, ctx.ada.doc._id)).status).toBe(403);
    expect((await start(ctx.tutor, ctx.other, ctx.zain.doc._id)).status).toBe(403);
  });

  it("parents can't open a thread with leaders, parents or accountants; nobody messages themselves", async () => {
    expect((await start(ctx.mum, ctx.admin, ctx.ada.doc._id)).status).toBe(403);
    expect((await start(ctx.mum, ctx.dad, ctx.ada.doc._id)).status).toBe(403);
    expect((await start(ctx.mum, ctx.accountant, ctx.ada.doc._id)).status).toBe(403);
    expect((await start(ctx.mum, ctx.mum, ctx.ada.doc._id)).status).toBe(400);
  });

  it("a leader can write to any guardian, and the parent can then reply", async () => {
    const res = await start(ctx.admin, ctx.mum, ctx.ada.doc._id, "Could we meet this week?");
    expect(res.status).toBe(201);
    const back = await api().post(`/api/messages/conversations/${res.body.data.conversation._id}/messages`).set(ctx.mum.h).send({ body: "Yes, Thursday works." });
    expect(back.status).toBe(201);
  });

  it("students, accountants and anonymous users can't use messaging at all", async () => {
    expect((await api().get("/api/messages/conversations").set(ctx.ada.h)).status).toBe(403);
    expect((await api().get("/api/messages/conversations").set(ctx.accountant.h)).status).toBe(403);
    expect((await api().get("/api/messages/conversations")).status).toBe(401);
  });

  it("validates the message", async () => {
    expect((await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "   ")).status).toBe(400);
    expect((await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "x".repeat(2001))).status).toBe(400);
    expect((await api().post("/api/messages/conversations").set(ctx.mum.h).send({ studentId: "nope", recipientId: id(ctx.tutor), body: "hi" })).status).toBe(400);
  });

  it("an inactive teacher can't be messaged", async () => {
    ctx.tutor.user.isActive = false;
    await ctx.tutor.user.save();
    expect((await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).status).toBe(404);
  });
});

describe("contacts", () => {
  it("a parent sees each child with their teachers and what they teach", async () => {
    const res = await api().get("/api/messages/contacts").set(ctx.mum.h);
    expect(res.body.data.contacts).toHaveLength(1);
    const c = res.body.data.contacts[0];
    expect(c.student.name).toMatch(/Ada/);
    expect(c.student.className).toBe("Year 7");
    expect(c.people.map((p) => p.label).sort()).toEqual(["Class teacher", "Mathematics"]);
    expect(c.people.map((p) => p.userId)).not.toContain(id(ctx.stranger));
  });

  it("a teacher sees only the families of the students they teach", async () => {
    const res = await api().get("/api/messages/contacts").set(ctx.maths.h);
    expect(res.body.data.contacts).toHaveLength(1);
    expect(res.body.data.contacts[0].student.name).toMatch(/Ada/);
    expect(res.body.data.contacts[0].people.map((p) => p.userId).sort()).toEqual([id(ctx.mum), id(ctx.dad)].sort());
  });
});

describe("the conversation", () => {
  it("starting a thread twice continues the same one", async () => {
    const a = await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "First");
    const b = await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "Second");
    expect(b.body.data.conversation._id).toBe(a.body.data.conversation._id);
    expect(await Conversation.countDocuments()).toBe(1);
    // the teacher starting it from their side joins the same thread
    const c = await start(ctx.tutor, ctx.mum, ctx.ada.doc._id, "Third");
    expect(c.body.data.conversation._id).toBe(a.body.data.conversation._id);
    expect(await Message.countDocuments()).toBe(3);
  });

  it("each parent has their own thread with the same teacher", async () => {
    await start(ctx.mum, ctx.tutor, ctx.ada.doc._id);
    await start(ctx.dad, ctx.tutor, ctx.ada.doc._id);
    expect(await Conversation.countDocuments()).toBe(2);
    const list = (await api().get("/api/messages/conversations").set(ctx.mum.h)).body.data.conversations;
    expect(list).toHaveLength(1); // dad's thread isn't visible to mum
  });

  it("tracks unread per person and clears it when read", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    const url = `/api/messages/conversations/${c._id}`;
    await api().post(`${url}/messages`).set(ctx.mum.h).send({ body: "Another one" });
    expect((await api().get("/api/messages/unread-count").set(ctx.tutor.h)).body.data.unread).toBe(1); // conversations, not messages
    expect((await api().get("/api/messages/unread-count").set(ctx.mum.h)).body.data.unread).toBe(0);
    const list = (await api().get("/api/messages/conversations").set(ctx.tutor.h)).body.data;
    expect(list.conversations[0].unread).toBe(2);
    expect(list.conversations[0].lastFromMe).toBe(false);
    expect(list.conversations[0].lastMessagePreview).toBe("Another one");

    await api().post(`${url}/read`).set(ctx.tutor.h);
    expect((await api().get("/api/messages/unread-count").set(ctx.tutor.h)).body.data.unread).toBe(0);
    await api().post(`${url}/messages`).set(ctx.tutor.h).send({ body: "Thanks for getting in touch" });
    expect((await api().get("/api/messages/unread-count").set(ctx.mum.h)).body.data.unread).toBe(1);
  });

  it("returns messages oldest first and pages backwards", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "m1")).body.data.conversation;
    for (const body of ["m2", "m3", "m4"]) {
      await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.tutor.h).send({ body });
      await new Promise((r) => setTimeout(r, 5));
    }
    const page = (await api().get(`/api/messages/conversations/${c._id}?limit=2`).set(ctx.mum.h)).body.data;
    expect(page.messages.map((m) => m.body)).toEqual(["m3", "m4"]);
    expect(page.hasMore).toBe(true);
    const older = (await api().get(`/api/messages/conversations/${c._id}?limit=2&before=${encodeURIComponent(page.messages[0].createdAt)}`).set(ctx.mum.h)).body.data;
    expect(older.messages.map((m) => m.body)).toEqual(["m1", "m2"]);
    expect(older.hasMore).toBe(false);
    expect(page.messages[0].sender).toBe(id(ctx.tutor));
  });

  it("is private: only the two people in it can read or write, and leaders can't peek", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    const url = `/api/messages/conversations/${c._id}`;
    for (const u of [ctx.dad, ctx.maths, ctx.admin, ctx.other, ctx.stranger]) {
      expect((await api().get(url).set(u.h)).status).toBe(404);
      expect((await api().post(`${url}/messages`).set(u.h).send({ body: "hi" })).status).toBe(404);
      expect((await api().post(`${url}/read`).set(u.h)).status).toBe(404);
    }
    expect((await api().get("/api/messages/conversations/not-an-id").set(ctx.mum.h)).status).toBe(404);
  });

  it("messages can't be edited or deleted", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    const m = (await api().get(`/api/messages/conversations/${c._id}`).set(ctx.mum.h)).body.data.messages[0];
    expect((await api().patch(`/api/messages/conversations/${c._id}/messages/${m._id}`).set(ctx.mum.h).send({ body: "x" })).status).toBe(404);
    expect((await api().delete(`/api/messages/conversations/${c._id}/messages/${m._id}`).set(ctx.mum.h)).status).toBe(404);
  });

  it("a teacher who no longer teaches the child can't carry on, but the history stays readable", async () => {
    const c = (await start(ctx.mum, ctx.maths, ctx.ada.doc._id)).body.data.conversation;
    await Class.updateOne({ _id: ctx.ada.doc.class }, { $set: { subjects: [] } }); // maths teacher removed
    const url = `/api/messages/conversations/${c._id}`;
    expect((await api().post(`${url}/messages`).set(ctx.maths.h).send({ body: "hello" })).status).toBe(409);
    expect((await api().post(`${url}/messages`).set(ctx.mum.h).send({ body: "hello?" })).status).toBe(409);
    expect((await api().get(url).set(ctx.mum.h)).body.data.messages).toHaveLength(1);
  });

  it("a child moving class ends the old teacher's access to that family", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    await Student.updateOne({ _id: ctx.ada.doc._id }, { $set: { class: ctx.zain.doc.class } });
    expect((await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.tutor.h).send({ body: "hi" })).status).toBe(409);
  });
});

describe("notifying the other person", () => {
  it("tells them in the app and by email, linking straight to the thread", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id, "Is Ada struggling with fractions?")).body.data.conversation;
    const [n] = await inbox(ctx.tutor);
    expect(n.title).toBe("New message from Ngozi Eze");
    expect(n.body).toBe("About Ada: Is Ada struggling with fractions?");
    expect(n.link).toBe(`/dashboard/messages?c=${c._id}`);
    expect(await Delivery.countDocuments({ user: ctx.tutor.user._id, channel: "email" })).toBe(1);
    expect(await inbox(ctx.mum)).toHaveLength(0); // never notified about their own message
  });

  it("sends one notification and one email for a burst of messages", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    for (const body of ["a", "b", "c", "d"]) await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.mum.h).send({ body });
    expect(await inbox(ctx.tutor)).toHaveLength(1);
    expect(await Delivery.countDocuments({ user: ctx.tutor.user._id })).toBe(1);
    expect(await Message.countDocuments()).toBe(5);
  });

  it("tells them again once they've read the thread and a new message arrives", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    await new Promise((r) => setTimeout(r, 5));
    await api().post(`/api/messages/conversations/${c._id}/read`).set(ctx.tutor.h);
    await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.mum.h).send({ body: "Following up" });
    expect(await inbox(ctx.tutor)).toHaveLength(2);
  });

  it("respects a person who switched message emails off", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.tutor.h).send({ preferences: { messages: { email: false } } });
    await start(ctx.mum, ctx.tutor, ctx.ada.doc._id);
    expect(await inbox(ctx.tutor)).toHaveLength(1);
    expect(await Delivery.countDocuments({ user: ctx.tutor.user._id })).toBe(0);
  });
});

describe("abuse limits", () => {
  it("slows down someone sending a flood of messages", async () => {
    const c = (await start(ctx.mum, ctx.tutor, ctx.ada.doc._id)).body.data.conversation;
    await Message.insertMany(Array.from({ length: 59 }, () => ({ conversation: c._id, sender: ctx.mum.user._id, body: "spam" })));
    const res = await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.mum.h).send({ body: "one too many" });
    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/very quickly/);
    // the teacher is unaffected
    expect((await api().post(`/api/messages/conversations/${c._id}/messages`).set(ctx.tutor.h).send({ body: "reply" })).status).toBe(201);
  });
});
