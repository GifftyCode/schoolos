import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Notification from "../models/Notification.js";
import MeetingSession from "../models/MeetingSession.js";
import { ROLES } from "../utils/roles.js";
import { buildSlots } from "../services/meetings.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const session = (u, over = {}) => api().post("/api/meetings").set(u.h).send({ date: tomorrow(), startTime: "14:00", endTime: "15:00", slotMinutes: 15, ...over });
const sessionId = async () => String((await MeetingSession.findOne())._id);
const book = (u, id, body) => api().post(`/api/meetings/${id}/book`).set(u.h).send(body);

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [] });
  await settings.save();
  const year = settings.academicYears[0];
  const tutor = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Tutor" });
  const stranger = await as(ROLES.TEACHER, { firstName: "Chika", lastName: "Other" });
  const sTutor = await Staff.create({ user: tutor.user._id, staffId: "STF-1" });
  const sStranger = await Staff.create({ user: stranger.user._id, staffId: "STF-2" });
  const y7 = await Class.create({ name: "Year 7", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sTutor._id });
  await Class.create({ name: "Year 8", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, classTeacher: sStranger._id });
  const mum = await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze" });
  const dad = await as(ROLES.PARENT, { firstName: "Emeka", lastName: "Eze" });
  const other = await as(ROLES.PARENT, { firstName: "Zed", lastName: "Parent" });
  const adaUser = await createUser(ROLES.STUDENT, { firstName: "Ada", email: "k1@students.school.local" });
  const ada = await Student.create({ user: adaUser._id, studentId: "STU-1", dateOfBirth: new Date("2013-01-01"), gender: "female", class: y7._id, yearGroup: "Year 7", guardians: [{ parent: mum.user._id }, { parent: dad.user._id }] });
  const zainUser = await createUser(ROLES.STUDENT, { firstName: "Zain", email: "k2@students.school.local" });
  const zain = await Student.create({ user: zainUser._id, studentId: "STU-2", dateOfBirth: new Date("2013-01-01"), gender: "male", class: y7._id, yearGroup: "Year 7", guardians: [{ parent: other.user._id }] });
  const admin = await as(ROLES.ADMIN);
  ctx = { tutor, stranger, mum, dad, other, ada, zain, admin };
});

describe("cutting a block of time into slots", () => {
  it("makes equal slots and drops a last one that doesn't fit", () => {
    expect(buildSlots("14:00", "15:00", 15).map((s) => s.start)).toEqual(["14:00", "14:15", "14:30", "14:45"]);
    expect(buildSlots("14:00", "14:50", 20).map((s) => `${s.start}-${s.end}`)).toEqual(["14:00-14:20", "14:20-14:40"]);
    expect(buildSlots("14:00", "14:10", 15)).toEqual([]);
  });
});

describe("offering a session", () => {
  it("a teacher creates one, and overlapping sessions are refused", async () => {
    const res = await session(ctx.tutor);
    expect(res.status).toBe(201);
    expect(res.body.data.slots).toBe(4);
    expect((await session(ctx.tutor, { startTime: "14:30", endTime: "15:30" })).status).toBe(409);
    expect((await session(ctx.tutor, { startTime: "15:00", endTime: "16:00" })).status).toBe(201); // back to back is fine
  });
  it("rejects the past, a bad block, too many slots and an online session with no link", async () => {
    expect((await session(ctx.tutor, { date: "2020-01-01" })).status).toBe(400);
    expect((await session(ctx.tutor, { endTime: "13:00" })).status).toBe(400);
    expect((await session(ctx.tutor, { startTime: "08:00", endTime: "20:00", slotMinutes: 5 })).status).toBe(400);
    expect((await session(ctx.tutor, { mode: "online" })).status).toBe(400);
    expect((await session(ctx.tutor, { mode: "online", onlineLink: "https://meet.example.com/abc" })).status).toBe(201);
  });
  it("parents and students can't create sessions", async () => {
    expect((await session(ctx.mum)).status).toBe(403);
  });
});

describe("booking", () => {
  beforeEach(async () => { await session(ctx.tutor); });

  it("a parent sees their child's teacher's session, books a slot, and the teacher is told", async () => {
    const av = await api().get("/api/meetings/available").set(ctx.mum.h);
    const kid = av.body.data.children.find((c) => c.student.name.startsWith("Ada"));
    expect(kid.sessions).toHaveLength(1);
    const id = String(kid.sessions[0]._id);
    const res = await book(ctx.mum, id, { studentId: String(ctx.ada._id), start: "14:15", note: "Reading progress" });
    expect(res.status).toBe(201);
    const after = await api().get("/api/meetings/available").set(ctx.mum.h);
    const slots = after.body.data.children[0].sessions[0].slots;
    expect(slots.find((s) => s.start === "14:15")).toMatchObject({ booked: true, mine: true, note: "Reading progress" });
    const n = await Notification.findOne({ user: ctx.tutor.user._id, category: "meetings" });
    expect(n.title).toContain("Ngozi Eze booked a meeting");
  });
  it("the online link is shown only to a parent who has booked", async () => {
    await session(ctx.tutor, { startTime: "16:00", endTime: "17:00", mode: "online", onlineLink: "https://meet.example.com/abc" });
    const sid2 = String((await MeetingSession.findOne({ mode: "online" }))._id);
    const before = (await api().get("/api/meetings/available").set(ctx.mum.h)).body.data.children[0].sessions.find((x) => String(x._id) === sid2);
    expect(before.onlineLink).toBe("");
    await book(ctx.mum, sid2, { studentId: String(ctx.ada._id), start: "16:00" });
    const after = (await api().get("/api/meetings/available").set(ctx.mum.h)).body.data.children[0].sessions.find((x) => String(x._id) === sid2);
    expect(after.onlineLink).toBe("https://meet.example.com/abc");
    const other = (await api().get("/api/meetings/available").set(ctx.other.h)).body.data.children[0].sessions.find((x) => String(x._id) === sid2);
    expect(other.onlineLink).toBe("");
  });
  it("another parent sees the slot is taken but never who took it", async () => {
    await book(ctx.mum, await sessionId(), { studentId: String(ctx.ada._id), start: "14:00" });
    const av = await api().get("/api/meetings/available").set(ctx.other.h);
    const slot = av.body.data.children[0].sessions[0].slots.find((s) => s.start === "14:00");
    expect(slot).toEqual({ start: "14:00", end: "14:15", booked: true });
  });
  it("two parents can't take the same slot, and one child is booked once per session", async () => {
    const id = await sessionId();
    expect((await book(ctx.mum, id, { studentId: String(ctx.ada._id), start: "14:30" })).status).toBe(201);
    const second = await book(ctx.dad, id, { studentId: String(ctx.ada._id), start: "14:30" });
    expect(second.status).toBe(409);
    const again = await book(ctx.dad, id, { studentId: String(ctx.ada._id), start: "14:45" });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already has a meeting/);
  });
  it("simultaneous taps on one slot: exactly one wins", async () => {
    const id = await sessionId();
    const results = await Promise.all([
      book(ctx.mum, id, { studentId: String(ctx.ada._id), start: "14:00" }),
      book(ctx.other, id, { studentId: String(ctx.zain._id), start: "14:00" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await MeetingSession.findById(id)).slots.filter((s) => s.booking)).toHaveLength(1);
  });
  it("a parent can't book for someone else's child or a teacher who doesn't teach the child", async () => {
    const id = await sessionId();
    expect((await book(ctx.mum, id, { studentId: String(ctx.zain._id), start: "14:00" })).status).toBe(403);
    const mine = await session(ctx.stranger, { startTime: "16:00", endTime: "17:00" });
    expect(mine.status).toBe(201);
    const sid2 = String((await MeetingSession.findOne({ teacher: ctx.stranger.user._id }))._id);
    expect((await book(ctx.mum, sid2, { studentId: String(ctx.ada._id), start: "16:00" })).status).toBe(403);
    const av = await api().get("/api/meetings/available").set(ctx.mum.h);
    expect(av.body.data.children[0].sessions).toHaveLength(1); // the stranger's session isn't offered
  });
  it("only parents book; staff and students can't", async () => {
    expect((await book(ctx.tutor, await sessionId(), { studentId: String(ctx.ada._id), start: "14:00" })).status).toBe(403);
    expect((await api().get("/api/meetings/available").set(ctx.tutor.h)).status).toBe(403);
  });
});

describe("cancelling", () => {
  beforeEach(async () => {
    await session(ctx.tutor);
    await book(ctx.mum, await sessionId(), { studentId: String(ctx.ada._id), start: "14:00" });
  });
  const unbook = (u, body) => api().post(`/api/meetings/${ctx.id}/unbook`).set(u.h).send(body);
  beforeEach(async () => { ctx.id = await sessionId(); });

  it("the parent can cancel and the teacher is told; the slot is free again", async () => {
    expect((await unbook(ctx.mum, { start: "14:00" })).status).toBe(200);
    expect((await MeetingSession.findById(ctx.id)).slots[0].booking).toBeNull();
    expect(await Notification.countDocuments({ user: ctx.tutor.user._id, title: "A meeting was cancelled" })).toBe(1);
  });
  it("the teacher can cancel a booking and the parent is told why", async () => {
    expect((await unbook(ctx.tutor, { start: "14:00", reason: "I'm unwell." })).status).toBe(200);
    const n = await Notification.findOne({ user: ctx.mum.user._id, title: "A meeting was cancelled" });
    expect(n.body).toContain("I'm unwell.");
  });
  it("someone else's parent can't cancel it", async () => {
    expect((await unbook(ctx.other, { start: "14:00" })).status).toBe(403);
  });
  it("cancelling the whole session tells booked parents and closes it to new bookings", async () => {
    expect((await api().post(`/api/meetings/${ctx.id}/cancel`).set(ctx.other.h)).status).toBe(403);
    expect((await api().post(`/api/meetings/${ctx.id}/cancel`).set(ctx.tutor.h)).status).toBe(200);
    expect(await Notification.countDocuments({ user: ctx.mum.user._id, category: "meetings" })).toBe(1);
    expect((await book(ctx.dad, ctx.id, { studentId: String(ctx.ada._id), start: "14:15" })).status).toBe(404);
    const av = await api().get("/api/meetings/available").set(ctx.mum.h);
    expect(av.body.data.children[0].sessions).toHaveLength(0);
  });
});

describe("the teacher's agenda", () => {
  it("shows who booked each slot, to that teacher only (leaders can ask for everyone's)", async () => {
    await session(ctx.tutor);
    await book(ctx.mum, await sessionId(), { studentId: String(ctx.ada._id), start: "14:00", note: "Homework" });
    const mine = await api().get("/api/meetings/mine").set(ctx.tutor.h);
    expect(mine.body.data.sessions[0].slots[0]).toMatchObject({ booked: true, parent: "Ngozi Eze", student: "Ada student", note: "Homework" });
    expect((await api().get("/api/meetings/mine").set(ctx.stranger.h)).body.data.sessions).toHaveLength(0);
    expect((await api().get("/api/meetings/mine?scope=all").set(ctx.admin.h)).body.data.sessions).toHaveLength(1);
    expect((await api().get("/api/meetings/mine").set(ctx.mum.h)).status).toBe(403);
  });
});
