import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Subject from "../models/Subject.js";
import TimeSlot from "../models/TimeSlot.js";
import TimetableEntry from "../models/TimetableEntry.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
const ymd = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
let ctx;

async function authed(role, extra) {
  const user = await createUser(role, extra);
  const { token } = await loginAs(user);
  return { user, token, h: bearer(token) };
}

beforeEach(async () => {
  const admin = await authed(ROLES.ADMIN);
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(Date.now() - 60 * DAY), endDate: new Date(Date.now() + 200 * DAY), isCurrent: true,
    terms: [{ name: "Term 1", startDate: new Date(Date.now() - 30 * DAY), endDate: new Date(Date.now() + 60 * DAY) }],
  });
  await settings.save();
  const year = settings.academicYears[0];
  const [classA, classB] = await Class.create([
    { name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label },
    { name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label },
  ]);
  ctx = { admin, year, classA, classB };
});

const create = (body, h = ctx.admin.h) => api().post("/api/calendar/events").set(h).send(body);
const list = (h, from = ymd(-5), to = ymd(60)) => api().get(`/api/calendar/events?from=${from}&to=${to}`).set(h);
const titles = (res) => res.body.data.events.filter((e) => !e.derived).map((e) => e.title);

describe("managing events", () => {
  it("creates, updates and deletes an event (leadership only)", async () => {
    const made = await create({ title: "Founders' Day", type: "event", startDate: ymd(10), location: "Main Hall" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = made.body.data.event._id;
    expect(made.body.data.event).toMatchObject({ allDay: true, endDate: ymd(10), audienceRoles: [], classes: [] });

    const teacher = await authed(ROLES.TEACHER);
    expect((await create({ title: "x", startDate: ymd(1) }, teacher.h)).status).toBe(403);
    expect((await api().patch(`/api/calendar/events/${id}`).set(teacher.h).send({ title: "y" })).status).toBe(403);

    const upd = await api().patch(`/api/calendar/events/${id}`).set(ctx.admin.h).send({ title: "Founders' Day 2026", endDate: ymd(11) });
    expect(upd.body.data.event).toMatchObject({ title: "Founders' Day 2026", endDate: ymd(11) });
    expect((await api().delete(`/api/calendar/events/${id}`).set(ctx.admin.h)).status).toBe(200);
    expect(titles(await list(ctx.admin.h))).toEqual([]);
  });

  it("validates dates, times and classes", async () => {
    expect((await create({ title: "Bad", startDate: ymd(5), endDate: ymd(3) })).status).toBe(400);
    expect((await create({ title: "Needs a time", startDate: ymd(5), allDay: false })).status).toBe(400);
    expect((await create({ title: "Backwards", startDate: ymd(5), allDay: false, startTime: "10:00", endTime: "09:00" })).status).toBe(400);
    expect((await create({ title: "", startDate: ymd(5) })).status).toBe(400);
    const ghost = new mongoose.Types.ObjectId().toString();
    const res = await create({ title: "Ghost class", startDate: ymd(5), classes: [ghost] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/classes doesn't exist/);
  });

  it("rejects an update that would make the end precede the start", async () => {
    const id = (await create({ title: "Trip", type: "trip", startDate: ymd(10), endDate: ymd(12) })).body.data.event._id;
    const res = await api().patch(`/api/calendar/events/${id}`).set(ctx.admin.h).send({ startDate: ymd(20) });
    expect(res.status).toBe(200); // moving the start past the end pushes the end along
    expect(res.body.data.event.endDate >= res.body.data.event.startDate).toBe(true);
    const bad = await api().patch(`/api/calendar/events/${id}`).set(ctx.admin.h).send({ endDate: ymd(1) });
    expect(bad.status).toBe(400);
  });
});

describe("who sees what", () => {
  async function family() {
    const parent = await authed(ROLES.PARENT);
    const studentUser = await createUser(ROLES.STUDENT);
    await Student.create({
      user: studentUser._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "male",
      class: ctx.classA._id, yearGroup: "Year 7", guardians: [{ parent: parent.user._id }],
    });
    const studentLogin = await loginAs(studentUser);
    const otherParent = await authed(ROLES.PARENT);
    return { parent, student: { h: bearer(studentLogin.token) }, otherParent };
  }

  it("shows whole-school events to everyone", async () => {
    await create({ title: "Founders' Day", startDate: ymd(5) });
    const { parent, student } = await family();
    const accountant = await authed(ROLES.ACCOUNTANT);
    for (const h of [parent.h, student.h, accountant.h]) expect(titles(await list(h))).toContain("Founders' Day");
  });

  it("restricts role-targeted events", async () => {
    await create({ title: "Staff briefing", startDate: ymd(5), audienceRoles: [ROLES.TEACHER, ROLES.FORM_TUTOR] });
    const teacher = await authed(ROLES.TEACHER);
    const { parent } = await family();
    expect(titles(await list(teacher.h))).toContain("Staff briefing");
    expect(titles(await list(parent.h))).not.toContain("Staff briefing");
    expect(titles(await list(ctx.admin.h))).toContain("Staff briefing"); // leadership sees all
  });

  it("restricts class-targeted events to that class's students and parents", async () => {
    await create({ title: "Year 7 trip", type: "trip", startDate: ymd(8), classes: [String(ctx.classA._id)] });
    const { parent, student, otherParent } = await family();
    expect(titles(await list(parent.h))).toContain("Year 7 trip");
    expect(titles(await list(student.h))).toContain("Year 7 trip");
    expect(titles(await list(otherParent.h))).not.toContain("Year 7 trip");
  });

  it("shows class events to the teachers of that class only", async () => {
    await create({ title: "Year 8 exam", type: "exam", startDate: ymd(8), classes: [String(ctx.classB._id)] });
    const teacherUser = await createUser(ROLES.TEACHER);
    const staff = await Staff.create({ user: teacherUser._id, staffId: "STF-1" });
    const subject = await Subject.create({ name: "Maths", code: "MTH" });
    await Class.updateOne({ _id: ctx.classB._id }, { $set: { subjects: [{ subject: subject._id, teacher: staff._id }] } });
    const mine = bearer((await loginAs(teacherUser)).token);
    const other = (await authed(ROLES.TEACHER)).h;
    expect(titles(await list(mine))).toContain("Year 8 exam");
    expect(titles(await list(other))).not.toContain("Year 8 exam");
  });

  it("includes multi-day events that overlap the range and derived term dates", async () => {
    await create({ title: "Mid-term break", type: "holiday", startDate: ymd(-3), endDate: ymd(3) });
    const res = await list(ctx.admin.h, ymd(1), ymd(2));
    expect(titles(res)).toContain("Mid-term break");
    const wide = await list(ctx.admin.h, ymd(-40), ymd(70));
    const derived = wide.body.data.events.filter((e) => e.derived);
    expect(derived.map((e) => e.title)).toEqual(expect.arrayContaining([expect.stringMatching(/Term 1 begins/), expect.stringMatching(/Term 1 ends/)]));
  });

  it("limits the range and requires sign-in", async () => {
    expect((await api().get("/api/calendar/events")).status).toBe(401);
    expect((await list(ctx.admin.h, ymd(0), ymd(900))).status).toBe(400);
  });
});

describe("calendar subscription feed", () => {
  it("serves a personal .ics feed by secret link, scoped to the user's audience", async () => {
    await create({ title: "Open; day, 2026", startDate: ymd(5), location: "Hall" });
    await create({ title: "Staff only", startDate: ymd(6), audienceRoles: [ROLES.TEACHER] });
    const parent = await authed(ROLES.PARENT);

    const link = await api().get("/api/calendar/feed-link").set(parent.h);
    const url = new URL(link.body.data.url);
    expect(url.pathname).toMatch(/^\/api\/calendar\/feed\/[a-f0-9]{48}\.ics$/);

    const feed = await api().get(url.pathname); // no auth header: the token is the credential
    expect(feed.status).toBe(200);
    expect(feed.headers["content-type"]).toMatch(/text\/calendar/);
    expect(feed.text).toContain("BEGIN:VCALENDAR");
    expect(feed.text).toContain("SUMMARY:Open\\; day\\, 2026");
    expect(feed.text).not.toContain("Staff only");
    expect(feed.text).toContain("\r\n");
  });

  it("returns the same link until rotated, and rotating kills the old one", async () => {
    const parent = await authed(ROLES.PARENT);
    // supertest binds a random port per request, so compare only the secret path.
    const path = (res) => new URL(res.body.data.url).pathname;
    const a = path(await api().get("/api/calendar/feed-link").set(parent.h));
    const b = path(await api().get("/api/calendar/feed-link").set(parent.h));
    expect(a).toBe(b);
    const c = path(await api().post("/api/calendar/feed-link/rotate").set(parent.h));
    expect(c).not.toBe(a);
    expect((await api().get(a)).status).toBe(404);
    expect((await api().get(c)).status).toBe(200);
  });

  it("rejects unknown tokens and deactivated users", async () => {
    expect((await api().get(`/api/calendar/feed/${"0".repeat(48)}.ics`)).status).toBe(404);
    const parent = await authed(ROLES.PARENT);
    const path = new URL((await api().get("/api/calendar/feed-link").set(parent.h)).body.data.url).pathname;
    const { default: User } = await import("../models/User.js");
    await User.updateOne({ _id: parent.user._id }, { isActive: false });
    expect((await api().get(path)).status).toBe(404);
  });

  it("never exposes the feed token through the profile endpoint", async () => {
    const parent = await authed(ROLES.PARENT);
    await api().get("/api/calendar/feed-link").set(parent.h);
    const me = await api().get("/api/auth/me").set(parent.h);
    expect(JSON.stringify(me.body)).not.toMatch(/calendarFeedToken/);
  });
});

describe("integrations", () => {
  it("a whole-school holiday closes the timetable for that day", async () => {
    const maths = await Subject.create({ name: "Maths", code: "MTH" });
    const teacherUser = await createUser(ROLES.TEACHER);
    const staff = await Staff.create({ user: teacherUser._id, staffId: "STF-1" });
    await Class.updateOne({ _id: ctx.classA._id }, { $set: { subjects: [{ subject: maths._id, teacher: staff._id }] } });
    const slot = await TimeSlot.create({ name: "Period 1", startTime: "08:00", endTime: "08:40" });
    const term = ctx.year.terms[0];
    for (const dow of [1, 2, 3, 4, 5]) {
      await TimetableEntry.create({ academicYearId: ctx.year._id, termId: term._id, class: ctx.classA._id, subject: maths._id, slot: slot._id, dayOfWeek: dow });
    }
    const weekRes = await api().get(`/api/timetable/week?classId=${ctx.classA._id}`).set(ctx.admin.h);
    const wednesday = weekRes.body.data.days[2];
    expect(wednesday.lessons).toHaveLength(1);

    await create({ title: "Public holiday", type: "holiday", startDate: wednesday.date });
    const after = await api().get(`/api/timetable/week?classId=${ctx.classA._id}`).set(ctx.admin.h);
    expect(after.body.data.days[2]).toMatchObject({ closed: "Public holiday", lessons: [] });
    expect(after.body.data.days[1].lessons).toHaveLength(1); // other days unaffected

    // a class-specific "holiday" must NOT close the whole school
    await create({ title: "Year 8 only", type: "holiday", startDate: weekRes.body.data.days[0].date, classes: [String(ctx.classB._id)] });
    const again = await api().get(`/api/timetable/week?classId=${ctx.classA._id}`).set(ctx.admin.h);
    expect(again.body.data.days[0].lessons).toHaveLength(1);
  });

  it("adds upcoming events to every dashboard", async () => {
    await create({ title: "Sports Day", type: "sports", startDate: ymd(4) });
    await create({ title: "Past event", startDate: ymd(-20) });
    const teacher = await authed(ROLES.TEACHER);
    const res = await api().get("/api/dashboard").set(teacher.h);
    expect(res.body.data.upcomingEvents.map((e) => e.title)).toEqual(["Sports Day"]);
  });
});
