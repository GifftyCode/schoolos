import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import TimeSlot from "../models/TimeSlot.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Substitution from "../models/Substitution.js";
import Attendance from "../models/Attendance.js";
import SubjectAttendance from "../models/SubjectAttendance.js";
import CalendarEvent from "../models/CalendarEvent.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
let ctx;

async function teacher(first) {
  const user = await createUser(ROLES.TEACHER, { firstName: first, lastName: "Teacher" });
  const staff = await Staff.create({ user: user._id, staffId: `STF-${first}` });
  return { user, staff, h: bearer((await loginAs(user)).token) };
}

/** The most recent weekday on or before today (lessons only run Mon–Fri). */
function lastSchoolDay() {
  let d = schoolToday();
  while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() - DAY);
  return d;
}

beforeEach(async () => {
  const admin = { h: bearer((await loginAs(await createUser(ROLES.ADMIN))).token) };
  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true,
    terms: [{ name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) }],
  });
  await settings.save();
  const year = settings.academicYears[0];
  const term = year.terms[0];

  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const ade = await teacher("Ade");
  const bisi = await teacher("Bisi");
  const klass = await Class.create({
    name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label,
    subjects: [{ subject: maths._id, teacher: ade.staff._id }],
  });
  const p1 = await TimeSlot.create({ name: "Period 1", startTime: "08:00", endTime: "08:40" });
  const p2 = await TimeSlot.create({ name: "Period 2", startTime: "08:40", endTime: "09:20" });
  const p3 = await TimeSlot.create({ name: "Period 3", startTime: "09:40", endTime: "10:20" });

  const day = lastSchoolDay();
  const dow = day.getUTCDay();
  // Maths in periods 1 and 2 (a double lesson) on that weekday.
  const e1 = await TimetableEntry.create({ academicYearId: year._id, termId: term._id, class: klass._id, subject: maths._id, slot: p1._id, dayOfWeek: dow });
  const e2 = await TimetableEntry.create({ academicYearId: year._id, termId: term._id, class: klass._id, subject: maths._id, slot: p2._id, dayOfWeek: dow });

  const parent = await createUser(ROLES.PARENT);
  const students = [];
  for (let i = 1; i <= 3; i++) {
    const u = await createUser(ROLES.STUDENT);
    students.push(await Student.create({
      user: u._id, studentId: `STU-${i}`, dateOfBirth: new Date("2013-01-01"), gender: "female", class: klass._id,
      yearGroup: "Year 7", guardians: [{ parent: parent.user?._id ?? parent._id }],
    }));
  }
  ctx = { admin, year, term, maths, ade, bisi, klass, p1, p2, p3, e1, e2, day, dow, students, parent };
});

const markBody = (slot, status = "present", extra = {}) => ({
  classId: String(ctx.klass._id), subjectId: String(ctx.maths._id), slotId: String(slot._id), date: iso(ctx.day),
  entries: ctx.students.map((s) => ({ studentId: String(s._id), status })), ...extra,
});
const mark = (h, body) => api().post("/api/attendance/subject").set(h).send(body);

describe("marking a lesson", () => {
  it("lets the lesson's teacher mark it, per period", async () => {
    const res = await mark(ctx.ade.h, markBody(ctx.p1));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.entries).toHaveLength(3);
    expect(await SubjectAttendance.countDocuments({ slot: ctx.p1._id })).toBe(3);
  });

  it("keeps two periods of the same subject on one day separate (double lesson)", async () => {
    await mark(ctx.ade.h, markBody(ctx.p1, "present"));
    const second = markBody(ctx.p2, "present");
    second.entries[0].status = "absent"; // Leaves after the first period
    expect((await mark(ctx.ade.h, second)).status).toBe(200);

    const total = await SubjectAttendance.countDocuments({ subject: ctx.maths._id });
    expect(total).toBe(6);
    const first = await SubjectAttendance.findOne({ student: ctx.students[0]._id, slot: ctx.p1._id });
    const later = await SubjectAttendance.findOne({ student: ctx.students[0]._id, slot: ctx.p2._id });
    expect([first.status, later.status]).toEqual(["present", "absent"]);
  });

  it("is idempotent: re-marking a period updates it instead of duplicating", async () => {
    await mark(ctx.ade.h, markBody(ctx.p1, "present"));
    await mark(ctx.ade.h, markBody(ctx.p1, "late"));
    expect(await SubjectAttendance.countDocuments({ slot: ctx.p1._id })).toBe(3);
    expect((await SubjectAttendance.findOne({ slot: ctx.p1._id })).status).toBe("late");
  });

  it("rejects a lesson that isn't on the timetable", async () => {
    const res = await mark(ctx.ade.h, markBody(ctx.p3));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/isn't on the timetable/);
  });

  it("rejects future dates, weekends and holidays", async () => {
    const future = await mark(ctx.ade.h, markBody(ctx.p1, "present", { date: iso(new Date(Date.now() + 3 * DAY)) }));
    expect(future.status).toBe(400);
    expect(future.body.message).toMatch(/hasn't happened yet/);

    await CalendarEvent.create({ title: "Public holiday", type: "holiday", startDate: ctx.day, endDate: ctx.day });
    const closed = await mark(ctx.ade.h, markBody(ctx.p1));
    expect(closed.status).toBe(400);
    expect(closed.body.message).toMatch(/closed that day \(Public holiday\)/);
  });
});

describe("who may mark a lesson", () => {
  it("refuses a teacher who doesn't teach it", async () => {
    const res = await mark(ctx.bisi.h, markBody(ctx.p1));
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/not the teacher of this lesson/);
  });

  it("hands the register to the substitute when cover is arranged", async () => {
    await Substitution.create({ entry: ctx.e1._id, date: ctx.day, substitute: ctx.bisi.staff._id });
    expect((await mark(ctx.bisi.h, markBody(ctx.p1))).status).toBe(200);
    const original = await mark(ctx.ade.h, markBody(ctx.p1));
    expect(original.status).toBe(403);
    expect(original.body.message).toMatch(/covered by another teacher/);
    // cover is for that period only
    expect((await mark(ctx.ade.h, markBody(ctx.p2))).status).toBe(200);
  });

  it("lets leadership mark any real lesson", async () => {
    expect((await mark(ctx.admin.h, markBody(ctx.p1))).status).toBe(200);
  });

  it("rejects students from outside the class", async () => {
    const outsiderUser = await createUser(ROLES.STUDENT);
    const outsider = await Student.create({
      user: outsiderUser._id, studentId: "STU-X", dateOfBirth: new Date("2013-01-01"), gender: "male",
      guardians: [{ parent: ctx.students[0].guardians[0].parent }],
    });
    const body = markBody(ctx.p1);
    body.entries.push({ studentId: String(outsider._id), status: "present" });
    expect((await mark(ctx.ade.h, body)).status).toBe(400);
  });
});

describe("period marks vs older whole-day marks", () => {
  it("replaces a legacy subject-day mark so the lesson isn't counted twice", async () => {
    const legacy = markBody(ctx.p1);
    delete legacy.slotId;
    expect((await mark(ctx.ade.h, legacy)).status).toBe(200); // old flow still works
    expect(await SubjectAttendance.countDocuments({ slot: null })).toBe(3);

    await mark(ctx.ade.h, markBody(ctx.p1, "absent"));
    expect(await SubjectAttendance.countDocuments({ slot: null })).toBe(0);
    expect(await SubjectAttendance.countDocuments({ slot: ctx.p1._id })).toBe(3);
  });
});

describe("GET /api/attendance/lessons", () => {
  const lessons = (h, date = iso(ctx.day)) => api().get(`/api/attendance/lessons?date=${date}`).set(h);

  it("lists my lessons for the day with their marked status", async () => {
    let res = await lessons(ctx.ade.h);
    expect(res.status).toBe(200);
    expect(res.body.data.lessons.map((l) => l.slot.name)).toEqual(["Period 1", "Period 2"]);
    expect(res.body.data.lessons.every((l) => l.marked === null)).toBe(true);
    expect(res.body.data.canMark).toBe(true);

    const body = markBody(ctx.p1);
    body.entries[0].status = "absent";
    await mark(ctx.ade.h, body);
    res = await lessons(ctx.ade.h);
    expect(res.body.data.lessons[0].marked).toEqual({ total: 3, absent: 1, late: 0 });
    expect(res.body.data.lessons[1].marked).toBeNull();
  });

  it("shows cover to the original teacher as taken by someone else, and to the substitute as theirs", async () => {
    await Substitution.create({ entry: ctx.e1._id, date: ctx.day, substitute: ctx.bisi.staff._id });
    const mine = await lessons(ctx.ade.h);
    expect(mine.body.data.lessons.find((l) => l.slot.name === "Period 1").coveredAway).toBe(true);
    expect(mine.body.data.lessons.find((l) => l.slot.name === "Period 2").coveredAway).toBe(false);
    const theirs = await lessons(ctx.bisi.h);
    expect(theirs.body.data.lessons).toHaveLength(1);
    expect(theirs.body.data.lessons[0]).toMatchObject({ coveredAway: false });
  });

  it("returns nothing at weekends and flags future dates as not markable", async () => {
    const sunday = new Date(schoolToday().getTime());
    while (sunday.getUTCDay() !== 0) sunday.setUTCDate(sunday.getUTCDate() + 1);
    expect((await lessons(ctx.ade.h, iso(sunday))).body.data.lessons).toEqual([]);
    const future = await lessons(ctx.ade.h, iso(new Date(Date.now() + 3 * DAY)));
    expect(future.body.data.canMark).toBe(false);
  });

  it("is closed to students and parents", async () => {
    const p = bearer((await loginAs(await createUser(ROLES.PARENT))).token);
    expect((await lessons(p)).status).toBe(403);
  });
});

describe("what students and parents see", () => {
  async function asParent() {
    const { default: User } = await import("../models/User.js");
    const parentUser = await User.findById(ctx.students[0].guardians[0].parent);
    return bearer((await loginAs(parentUser)).token);
  }

  it("names the skipped period in the discrepancy report", async () => {
    await Attendance.create({ student: ctx.students[0]._id, class: ctx.klass._id, date: ctx.day, status: "present", markedBy: ctx.ade.user._id });
    const body = markBody(ctx.p2, "present");
    body.entries[0].status = "absent";
    await mark(ctx.ade.h, body);

    const res = await api().get(`/api/attendance/subject/student/${ctx.students[0]._id}`).set(await asParent());
    expect(res.status).toBe(200);
    expect(res.body.data.discrepancies).toHaveLength(1);
    expect(res.body.data.discrepancies[0].missedSubjects[0]).toMatchObject({ name: "Mathematics", period: "Period 2", startTime: "08:40" });
  });

  it("alerts the parent on the dashboard about lessons missed while in school", async () => {
    await Attendance.create({ student: ctx.students[0]._id, class: ctx.klass._id, date: ctx.day, status: "present", markedBy: ctx.ade.user._id });
    const body = markBody(ctx.p2, "present");
    body.entries[0].status = "absent";
    await mark(ctx.ade.h, body);
    // student 2 absent from the lesson but ALSO absent from school: not a "skip"
    await Attendance.create({ student: ctx.students[1]._id, class: ctx.klass._id, date: ctx.day, status: "absent", markedBy: ctx.ade.user._id });
    await SubjectAttendance.updateOne({ student: ctx.students[1]._id, slot: ctx.p2._id }, { status: "absent" });

    const res = await api().get("/api/dashboard").set(await asParent());
    const kids = res.body.data.children;
    const first = kids.find((k) => k.studentId === "STU-1");
    const second = kids.find((k) => k.studentId === "STU-2");
    expect(first.missedLessons).toEqual([{ date: iso(ctx.day), subject: "Mathematics", period: "Period 2", startTime: "08:40" }]);
    expect(second.missedLessons).toEqual([]);
  });
});

describe("upgrading an existing database", () => {
  it("replaces the old per-subject-per-day unique index so double lessons can be stored", async () => {
    // Simulate a database created before period-level attendance existed.
    await SubjectAttendance.collection.dropIndexes();
    await SubjectAttendance.collection.createIndex({ student: 1, subject: 1, date: 1 }, { unique: true, name: "legacy_unique" });
    const base = {
      student: ctx.students[0]._id, class: ctx.klass._id, subject: ctx.maths._id, date: ctx.day,
      status: "present", markedBy: ctx.ade.user._id,
    };
    await SubjectAttendance.create({ ...base, slot: ctx.p1._id });
    await expect(SubjectAttendance.create({ ...base, slot: ctx.p2._id })).rejects.toThrow(/duplicate key/); // the old rule blocks it

    await SubjectAttendance.syncIndexes(); // what server.js runs at startup

    const names = (await SubjectAttendance.collection.indexes()).map((i) => i.name);
    expect(names).not.toContain("legacy_unique");
    await expect(SubjectAttendance.create({ ...base, slot: ctx.p2._id })).resolves.toBeTruthy();
    // ...while a true duplicate of the same lesson is still refused
    await expect(SubjectAttendance.create({ ...base, slot: ctx.p2._id })).rejects.toThrow(/duplicate key/);
    // existing data is untouched
    expect(await SubjectAttendance.countDocuments()).toBe(2);
  });
});

describe("saving a register later without overwriting someone else's marks", () => {
  const entries = (statuses, baseline) => ctx.students.map((s, i) => ({ studentId: String(s._id), status: statuses[i], ...(baseline !== undefined ? { baseline: Array.isArray(baseline) ? baseline[i] : baseline } : {}) }));
  const lesson = (e) => ({ ...markBody(ctx.p1), entries: e });
  const stored = async (i) => (await SubjectAttendance.findOne({ student: ctx.students[i]._id, slot: ctx.p1._id }))?.status ?? null;

  it("saves everything when nothing has changed since the register was opened", async () => {
    const res = await mark(ctx.ade.h, lesson(entries(["present", "absent", "late"], null)));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ saved: 3, conflicts: [] });
    expect([await stored(0), await stored(1), await stored(2)]).toEqual(["present", "absent", "late"]);
  });

  it("leaves a mark alone if someone else changed it meanwhile, and says which", async () => {
    await mark(ctx.admin.h, lesson(entries(["absent", "present", "present"]).slice(0, 1))); // the office marks student 1 absent
    const res = await mark(ctx.ade.h, lesson(entries(["present", "present", "present"], null)));
    expect(res.status).toBe(200);
    expect(res.body.data.saved).toBe(2);
    expect(res.body.data.conflicts).toEqual([{ studentId: String(ctx.students[0]._id), current: "absent", yours: "present" }]);
    expect(res.body.message).toMatch(/except 1 changed by someone else/);
    expect([await stored(0), await stored(1), await stored(2)]).toEqual(["absent", "present", "present"]); // theirs kept, the rest saved
  });

  it("is not a conflict when they already agree", async () => {
    await mark(ctx.admin.h, lesson(entries(["late", "present", "present"]).slice(0, 1)));
    const res = await mark(ctx.ade.h, lesson(entries(["late", "present", "present"], null)));
    expect(res.body.data).toMatchObject({ saved: 3, conflicts: [] });
  });

  it("lets the teacher choose their own mark by resending against what's there now", async () => {
    await mark(ctx.admin.h, lesson(entries(["absent", "present", "present"]).slice(0, 1)));
    const again = await mark(ctx.ade.h, lesson(entries(["present", "present", "present"], ["absent", null, null]).slice(0, 1)));
    expect(again.body.data).toMatchObject({ saved: 1, conflicts: [] });
    expect(await stored(0)).toBe("present");
  });

  it("saves nothing, and says so plainly, when every mark was changed", async () => {
    await mark(ctx.admin.h, lesson(entries(["absent", "absent", "absent"])));
    const res = await mark(ctx.ade.h, lesson(entries(["present", "present", "present"], null)));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ saved: 0, entries: [] });
    expect(res.body.data.conflicts).toHaveLength(3);
    expect(res.body.message).toMatch(/Nothing saved/);
  });

  it("works as it always did when no baseline is sent (the normal online save replaces marks)", async () => {
    await mark(ctx.admin.h, lesson(entries(["absent", "absent", "absent"])));
    const res = await mark(ctx.ade.h, lesson(entries(["present", "present", "present"])));
    expect(res.body.data).toMatchObject({ saved: 3, conflicts: [] });
    expect(await stored(0)).toBe("present");
  });

  it("still enforces who may mark the lesson, and rejects a bad baseline", async () => {
    expect((await mark(ctx.bisi.h, lesson(entries(["present", "present", "present"], null)))).status).toBe(403);
    expect((await mark(ctx.ade.h, lesson(entries(["present", "present", "present"], "maybe")))).status).toBe(400);
  });
});

describe("the daily register saved later", () => {
  const daily = (statuses, baseline) => ({ classId: String(ctx.klass._id), date: iso(ctx.day), entries: ctx.students.map((s, i) => ({ studentId: String(s._id), status: statuses[i], ...(baseline !== undefined ? { baseline } : {}) })) });
  const post = (h, body) => api().post("/api/attendance").set(h).send(body);
  beforeEach(async () => { await Class.updateOne({ _id: ctx.klass._id }, { classTeacher: ctx.ade.staff._id }); });

  it("keeps a clashing mark and reports it, saving the rest", async () => {
    await post(ctx.admin.h, { ...daily(["present", "present", "present"]), entries: daily(["present"]).entries.slice(0, 1) }); // student 1 marked present by the office
    const res = await post(ctx.ade.h, daily(["absent", "absent", "present"], null));
    expect(res.status).toBe(200);
    expect(res.body.data.saved).toBe(2);
    expect(res.body.data.conflicts).toEqual([{ studentId: String(ctx.students[0]._id), current: "present", yours: "absent" }]);
    const rows = await Attendance.find({ date: new Date(`${iso(ctx.day)}T00:00:00Z`) });
    const by = Object.fromEntries(rows.map((r) => [String(r.student), r.status]));
    expect(by[String(ctx.students[0]._id)]).toBe("present");
    expect(by[String(ctx.students[1]._id)]).toBe("absent");
  });

  it("works unchanged without a baseline", async () => {
    const res = await post(ctx.ade.h, daily(["present", "late", "absent"]));
    expect(res.body.data).toMatchObject({ saved: 3, conflicts: [] });
    expect(await Attendance.countDocuments()).toBe(3);
  });
});
