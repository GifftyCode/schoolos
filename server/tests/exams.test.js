import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Room from "../models/Room.js";
import Assessment from "../models/Assessment.js";
import CalendarEvent from "../models/CalendarEvent.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
const ymd = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
/** A weekday (never Sunday) `n`+ days ahead, so date rules don't depend on today's weekday. */
const weekday = (n) => { let d = n; while ([0].includes(new Date(Date.now() + d * DAY).getUTCDay())) d += 1; return ymd(d); };
let ctx;

const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const staffFor = async (first) => {
  const a = await as(ROLES.TEACHER, { firstName: first, lastName: "Teacher" });
  return { ...a, staff: await Staff.create({ user: a.user._id, staffId: `STF-${first}` }) };
};

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true,
    terms: [{ name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) }],
  });
  await settings.save();
  const year = settings.academicYears[0];
  const term = year.terms[0];

  const ade = await staffFor("Ade");
  const bisi = await staffFor("Bisi");
  const chika = await staffFor("Chika");
  const [maths, english] = await Subject.create([{ name: "Mathematics", code: "MTH" }, { name: "English", code: "ENG" }]);
  const [c7, c8] = await Class.create([
    { name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, subjects: [{ subject: maths._id, teacher: ade.staff._id }, { subject: english._id, teacher: bisi.staff._id }] },
    { name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, subjects: [{ subject: maths._id, teacher: bisi.staff._id }] },
  ]);
  const mk = (klass, subject, teacher, o = {}) => Assessment.create({
    class: klass._id, subject: subject._id, teacher: teacher.staff._id, createdBy: teacher.user._id,
    academicYearId: year._id, academicYearLabel: year.label, termId: term._id, termLabel: "Term 1",
    name: "End of term exam", type: "exam", maxScore: 100, weight: 100, ...o,
  });
  const exam7m = await mk(c7, maths, ade);
  const exam7e = await mk(c7, english, bisi);
  const exam8m = await mk(c8, maths, bisi);
  const quiz7 = await mk(c7, maths, ade, { name: "Quiz", type: "quiz" });
  const [hall, labRoom] = await Room.create([{ name: "Main Hall" }, { name: "Room 2" }]);

  const admin = await as(ROLES.ADMIN);
  const parent = await as(ROLES.PARENT);
  const stranger = await as(ROLES.PARENT);
  const studentUser = await createUser(ROLES.STUDENT);
  await Student.create({ user: studentUser._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "male", class: c7._id, yearGroup: "Year 7", guardians: [{ parent: parent.user._id }] });
  const student = { h: bearer((await loginAs(studentUser)).token) };
  ctx = { term, year, ade, bisi, chika, c7, c8, exam7m, exam7e, exam8m, quiz7, hall, labRoom, admin, parent, stranger, student };
});

const body = (assessment, o = {}) => ({ assessmentId: String(assessment._id), date: weekday(10), startTime: "09:00", endTime: "11:00", ...o });
const create = (b, h = ctx.admin.h) => api().post("/api/exams/sittings").set(h).send(b);
const list = (h, q = "") => api().get(`/api/exams/sittings${q}`).set(h);

describe("scheduling exams", () => {
  it("schedules an exam and puts it on the calendar for that class only", async () => {
    const res = await create(body(ctx.exam7m, { roomId: String(ctx.hall._id), invigilatorIds: [String(ctx.chika.staff._id)], notes: "Calculators allowed" }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.sitting).toMatchObject({ startTime: "09:00", room: { name: "Main Hall" }, class: { name: "Year 7 Gold" } });

    const event = await CalendarEvent.findOne({ "source.kind": "exam" });
    expect(event).toMatchObject({ type: "exam", location: "Main Hall", startTime: "09:00", allDay: false });
    expect(event.classes.map(String)).toEqual([String(ctx.c7._id)]);

    const cal = (h) => api().get(`/api/calendar/events?from=${ymd(0)}&to=${ymd(30)}`).set(h);
    const titles = (r) => r.body.data.events.map((e) => e.title);
    expect(titles(await cal(ctx.parent.h)).some((t) => /Mathematics exam/.test(t))).toBe(true);
    expect(titles(await cal(ctx.student.h)).some((t) => /Mathematics exam/.test(t))).toBe(true);
    expect(titles(await cal(ctx.stranger.h)).some((t) => /Mathematics exam/.test(t))).toBe(false);
  });

  it("only schedules exams and tests, once each", async () => {
    const quiz = await create(body(ctx.quiz7));
    expect(quiz.status).toBe(400);
    expect(quiz.body.message).toMatch(/Only exams and tests/);
    expect((await create(body(ctx.exam7m))).status).toBe(201);
    const again = await create(body(ctx.exam7m, { date: weekday(12) }));
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already has a sitting/);
  });

  it("is leadership only", async () => {
    const teacher = await staffFor("Dayo");
    expect((await create(body(ctx.exam7m), teacher.h)).status).toBe(403);
    expect((await create(body(ctx.exam7m), ctx.parent.h)).status).toBe(403);
  });

  it("validates the time window, the term and the calendar", async () => {
    expect((await create(body(ctx.exam7m, { startTime: "11:00", endTime: "09:00" }))).status).toBe(400);
    const far = await create(body(ctx.exam7m, { date: ymd(200) }));
    expect(far.status).toBe(400);
    expect(far.body.message).toMatch(/outside Term 1/);
    const sunday = new Date(Date.now() + 14 * DAY);
    while (sunday.getUTCDay() !== 0) sunday.setUTCDate(sunday.getUTCDate() + 1);
    expect((await create(body(ctx.exam7m, { date: sunday.toISOString().slice(0, 10) }))).body.message).toMatch(/Sunday/);

    const day = weekday(20);
    await CalendarEvent.create({ title: "Public holiday", type: "holiday", startDate: new Date(day), endDate: new Date(day) });
    expect((await create(body(ctx.exam7m, { date: day }))).body.message).toMatch(/closed that day \(Public holiday\)/);
  });
});

describe("clash detection", () => {
  const day = weekday(10);

  it("blocks a class sitting two exams at once, but allows back-to-back", async () => {
    await create(body(ctx.exam7m, { date: day }));
    const clash = await create(body(ctx.exam7e, { date: day, startTime: "10:30", endTime: "12:00" }));
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/Year 7 Gold already sits Mathematics/);
    expect((await create(body(ctx.exam7e, { date: day, startTime: "11:00", endTime: "12:30" }))).status).toBe(201);
  });

  it("blocks a double-booked room", async () => {
    await create(body(ctx.exam7m, { date: day, roomId: String(ctx.hall._id) }));
    const clash = await create(body(ctx.exam8m, { date: day, roomId: String(ctx.hall._id) }));
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/Main Hall is already booked/);
    expect((await create(body(ctx.exam8m, { date: day, roomId: String(ctx.labRoom._id) }))).status).toBe(201);
  });

  it("blocks an invigilator being in two places", async () => {
    await create(body(ctx.exam7m, { date: day, invigilatorIds: [String(ctx.chika.staff._id)] }));
    const clash = await create(body(ctx.exam8m, { date: day, invigilatorIds: [String(ctx.chika.staff._id)] }));
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/Chika Teacher is already invigilating/);
  });

  it("re-checks clashes when an exam is moved, ignoring itself", async () => {
    const a = (await create(body(ctx.exam7m, { date: day }))).body.data.sitting;
    await create(body(ctx.exam7e, { date: day, startTime: "13:00", endTime: "15:00" }));
    const blocked = await api().patch(`/api/exams/sittings/${a._id}`).set(ctx.admin.h).send({ startTime: "14:00", endTime: "16:00" });
    expect(blocked.status).toBe(409);
    const ok = await api().patch(`/api/exams/sittings/${a._id}`).set(ctx.admin.h).send({ endTime: "10:30" }); // overlaps only itself
    expect(ok.status).toBe(200);
    expect(ok.body.data.sitting.endTime).toBe("10:30");
  });

  it("reports who and what is free for a window", async () => {
    await create(body(ctx.exam7m, { date: day, roomId: String(ctx.hall._id), invigilatorIds: [String(ctx.chika.staff._id)] }));
    const res = await api().get(`/api/exams/free?date=${day}&startTime=10:00&endTime=12:00`).set(ctx.admin.h);
    expect(res.body.data.rooms.map((r) => r.name)).toEqual(["Room 2"]);
    expect(res.body.data.staff.map((s) => s.name)).not.toContain("Chika Teacher");
    expect(res.body.data.staff.map((s) => s.name)).toContain("Ade Teacher");
  });
});

describe("keeping the calendar in step", () => {
  it("updates the calendar entry when an exam moves and removes it when deleted", async () => {
    const a = (await create(body(ctx.exam7m, { roomId: String(ctx.hall._id) }))).body.data.sitting;
    await api().patch(`/api/exams/sittings/${a._id}`).set(ctx.admin.h).send({ startTime: "13:00", endTime: "15:00", roomId: String(ctx.labRoom._id) });
    const moved = await CalendarEvent.find({ "source.kind": "exam" });
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ startTime: "13:00", location: "Room 2" });

    await api().delete(`/api/exams/sittings/${a._id}`).set(ctx.admin.h);
    expect(await CalendarEvent.countDocuments({ "source.kind": "exam" })).toBe(0);
  });

  it("won't let the calendar editor change or delete an exam entry", async () => {
    await create(body(ctx.exam7m));
    const ev = await CalendarEvent.findOne({ "source.kind": "exam" });
    const patch = await api().patch(`/api/calendar/events/${ev._id}`).set(ctx.admin.h).send({ title: "Renamed" });
    expect(patch.status).toBe(409);
    expect(patch.body.message).toMatch(/managed by the exam timetable/);
    expect((await api().delete(`/api/calendar/events/${ev._id}`).set(ctx.admin.h)).status).toBe(409);
    const cal = await api().get(`/api/calendar/events?from=${ymd(0)}&to=${ymd(30)}`).set(ctx.admin.h);
    expect(cal.body.data.events.find((e) => e.type === "exam").managedBy).toBe("exam");
  });
});

describe("who sees the exam timetable", () => {
  beforeEach(async () => {
    await create(body(ctx.exam7m, { invigilatorIds: [String(ctx.chika.staff._id)] }));
    await create(body(ctx.exam8m, { date: weekday(11) }));
  });

  it("shows families only their child's class, without invigilators", async () => {
    for (const h of [ctx.parent.h, ctx.student.h]) {
      const res = await list(h);
      expect(res.body.data.sittings).toHaveLength(1);
      expect(res.body.data.sittings[0].class.name).toBe("Year 7 Gold");
      expect(res.body.data.sittings[0].invigilators).toBeUndefined();
    }
    expect((await list(ctx.stranger.h)).body.data.sittings).toHaveLength(0);
  });

  it("shows teachers their classes' exams plus any they invigilate", async () => {
    const mine = await list(ctx.ade.h); // teaches Year 7 maths
    expect(mine.body.data.sittings.map((s) => s.class.name)).toEqual(["Year 7 Gold"]);
    const duty = await list(ctx.chika.h); // teaches nothing, but invigilates Year 7
    expect(duty.body.data.sittings).toHaveLength(1);
    expect(duty.body.data.sittings[0].invigilating).toBe(true);
    expect(duty.body.data.sittings[0].invigilators.map((i) => i.name)).toEqual(["Chika Teacher"]);
    const bisi = await list(ctx.bisi.h); // teaches Year 7 English and Year 8 maths
    expect(bisi.body.data.sittings).toHaveLength(2);
  });

  it("shows leadership everything, filterable by class", async () => {
    expect((await list(ctx.admin.h)).body.data.sittings).toHaveLength(2);
    expect((await list(ctx.admin.h, `?classId=${ctx.c8._id}`)).body.data.sittings).toHaveLength(1);
  });

  it("is closed to other staff roles and anonymous users", async () => {
    expect((await list((await as(ROLES.ACCOUNTANT)).h)).status).toBe(403);
    expect((await api().get("/api/exams/sittings")).status).toBe(401);
  });
});

describe("leadership dashboard", () => {
  it("counts results waiting for moderation", async () => {
    await Assessment.updateOne({ _id: ctx.exam7m._id }, { status: "submitted" });
    await Assessment.updateOne({ _id: ctx.exam7e._id }, { status: "submitted" });
    const res = await api().get("/api/dashboard").set(ctx.admin.h);
    expect(res.body.data.awaitingModeration).toBe(2);
  });
});
