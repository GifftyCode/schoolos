import { describe, it, expect, beforeEach } from "vitest";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import TimetableEntry from "../models/TimetableEntry.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
let ctx;

async function authed(role) {
  const user = await createUser(role);
  const { token } = await loginAs(user);
  return { user, token, h: bearer(token) };
}

async function staffMember(first) {
  const user = await createUser(ROLES.TEACHER, { firstName: first, lastName: "Teacher" });
  const staff = await Staff.create({ user: user._id, staffId: `STF-${first}`, department: "Core" });
  return { user, staff, ...(await (async () => ({ token: (await loginAs(user)).token }))()) };
}

beforeEach(async () => {
  const admin = await authed(ROLES.ADMIN);

  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true,
    terms: [
      { name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) },
      { name: "Term 2", startDate: new Date(now + 90 * DAY), endDate: new Date(now + 180 * DAY) },
    ],
  });
  await settings.save();
  const year = settings.academicYears[0];
  const [t1, t2] = year.terms;

  const [maths, english] = await Subject.create([
    { name: "Mathematics", code: "MTH" }, { name: "English", code: "ENG" },
  ]);
  const ade = await staffMember("Ade");
  const bisi = await staffMember("Bisi");

  const [classA, classB] = await Class.create([
    { name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label,
      subjects: [{ subject: maths._id, teacher: ade.staff._id }, { subject: english._id, teacher: bisi.staff._id }] },
    { name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label,
      subjects: [{ subject: maths._id, teacher: ade.staff._id }, { subject: english._id, teacher: null }] },
  ]);

  const create = (path, body) => api().post(`/api/timetable/${path}`).set(admin.h).send(body);
  const p1 = (await create("slots", { name: "Period 1", startTime: "08:00", endTime: "08:40" })).body.data.slot;
  const p2 = (await create("slots", { name: "Period 2", startTime: "08:40", endTime: "09:20" })).body.data.slot;
  const brk = (await create("slots", { name: "Break", kind: "break", startTime: "09:20", endTime: "09:40" })).body.data.slot;
  const r1 = (await create("rooms", { name: "Room 1" })).body.data.room;
  const r2 = (await create("rooms", { name: "Lab 1", type: "laboratory" })).body.data.room;

  ctx = { admin, t1, t2, year, maths, english, ade, bisi, classA, classB, p1, p2, brk, r1, r2, create };
});

const lesson = (o = {}) => ({
  classId: String(ctx.classA._id), termId: String(ctx.t1._id), subjectId: String(ctx.maths._id),
  slotId: ctx.p1._id, dayOfWeek: 1, ...o,
});

describe("bell schedule", () => {
  it("rejects overlapping periods and inverted times, allows back-to-back", async () => {
    expect((await ctx.create("slots", { name: "Clash", startTime: "08:30", endTime: "09:00" })).status).toBe(409);
    expect((await ctx.create("slots", { name: "Bad", startTime: "10:00", endTime: "09:00" })).status).toBe(400);
    expect((await ctx.create("slots", { name: "Period 3", startTime: "09:40", endTime: "10:20" })).status).toBe(201);
  });

  it("is managed by leadership only but readable by everyone", async () => {
    const teacher = await authed(ROLES.TEACHER);
    expect((await api().get("/api/timetable/slots").set(teacher.h)).body.data.slots).toHaveLength(3);
    expect((await api().post("/api/timetable/slots").set(teacher.h).send({ name: "X", startTime: "13:00", endTime: "13:40" })).status).toBe(403);
  });

  it("won't delete a period that has lessons", async () => {
    await ctx.create("entries", lesson());
    const res = await api().delete(`/api/timetable/slots/${ctx.p1._id}`).set(ctx.admin.h);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/1 lesson/);
  });
});

describe("scheduling lessons", () => {
  it("derives the teacher from the class and schedules it", async () => {
    const res = await ctx.create("entries", lesson({ roomId: ctx.r1._id }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.lesson.teacher.name).toBe("Ade Teacher");
    expect(res.body.data.lesson.room.name).toBe("Room 1");
  });

  it("blocks a double-booked class, naming what is already there", async () => {
    await ctx.create("entries", lesson());
    const res = await ctx.create("entries", lesson({ subjectId: String(ctx.english._id) }));
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Year 7 Gold already has Mathematics on Monday/);
  });

  it("blocks a teacher teaching two classes at once", async () => {
    await ctx.create("entries", lesson());
    const res = await ctx.create("entries", lesson({ classId: String(ctx.classB._id) }));
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Ade Teacher already teaches Year 7 Gold/);
  });

  it("blocks a double-booked room", async () => {
    await ctx.create("entries", lesson({ roomId: ctx.r1._id }));
    const res = await ctx.create("entries", lesson({ classId: String(ctx.classB._id), slotId: ctx.p1._id, roomId: ctx.r1._id, subjectId: String(ctx.maths._id) }));
    expect(res.status).toBe(409);
  });

  it("allows the same teacher in a different period", async () => {
    await ctx.create("entries", lesson());
    const res = await ctx.create("entries", lesson({ classId: String(ctx.classB._id), slotId: ctx.p2._id }));
    expect(res.status).toBe(201);
  });

  it("refuses unschedulable inputs with a helpful message", async () => {
    const noTeacher = await ctx.create("entries", lesson({ classId: String(ctx.classB._id), subjectId: String(ctx.english._id) }));
    expect(noTeacher.status).toBe(400);
    expect(noTeacher.body.message).toMatch(/Assign a teacher/);

    const onBreak = await ctx.create("entries", lesson({ slotId: ctx.brk._id }));
    expect(onBreak.status).toBe(400);
    expect(onBreak.body.message).toMatch(/not a lesson period/);

    const weekend = await ctx.create("entries", lesson({ dayOfWeek: 6 }));
    expect(weekend.status).toBe(400);
  });

  it("rejects a term from a different academic year than the class", async () => {
    const settings = await SchoolSettings.getSettings();
    settings.academicYears.push({
      label: "2027/2028", startDate: new Date(Date.now() + 300 * DAY), endDate: new Date(Date.now() + 600 * DAY),
      terms: [{ name: "Term 1", startDate: new Date(Date.now() + 300 * DAY), endDate: new Date(Date.now() + 400 * DAY) }],
    });
    await settings.save();
    const other = settings.academicYears[1].terms[0];
    const res = await ctx.create("entries", lesson({ termId: String(other._id) }));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/belongs to 2026\/2027/);
  });

  it("moves a lesson, re-checking clashes, and deletes it", async () => {
    const a = (await ctx.create("entries", lesson())).body.data.lesson;
    await ctx.create("entries", lesson({ classId: String(ctx.classB._id), slotId: ctx.p2._id }));
    const clash = await api().patch(`/api/timetable/entries/${a.entryId}`).set(ctx.admin.h).send({ slotId: ctx.p2._id });
    expect(clash.status).toBe(409); // Ade already teaches Year 8 Blue in P2
    const ok = await api().patch(`/api/timetable/entries/${a.entryId}`).set(ctx.admin.h).send({ dayOfWeek: 2 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.lesson.dayOfWeek).toBe(2);
    expect((await api().delete(`/api/timetable/entries/${a.entryId}`).set(ctx.admin.h)).status).toBe(200);
    expect(await TimetableEntry.countDocuments()).toBe(1);
  });

  it("only leadership can change the timetable", async () => {
    const teacher = await authed(ROLES.TEACHER);
    const res = await api().post("/api/timetable/entries").set(teacher.h).send(lesson());
    expect(res.status).toBe(403);
  });
});

describe("teacher changes follow the class (single source of truth)", () => {
  it("moves the lesson to the new teacher's timetable automatically", async () => {
    await ctx.create("entries", lesson());
    const week = (token) => api().get("/api/timetable/week?mine=true").set(bearer(token));
    const count = (res) => res.body.data.days.reduce((n, d) => n + d.lessons.length, 0);

    expect(count(await week(ctx.ade.token))).toBe(1);
    expect(count(await week(ctx.bisi.token))).toBe(0);

    await Class.updateOne(
      { _id: ctx.classA._id, "subjects.subject": ctx.maths._id },
      { $set: { "subjects.$.teacher": ctx.bisi.staff._id } }
    );
    expect(count(await week(ctx.ade.token))).toBe(0);
    expect(count(await week(ctx.bisi.token))).toBe(1);
  });

  it("reports a clash created by reassigning a teacher", async () => {
    await ctx.create("entries", lesson());                                  // Ade, Year 7, Mon P1 (maths)
    await ctx.create("entries", lesson({ subjectId: String(ctx.english._id), dayOfWeek: 2 })); // Bisi, Year 7, Tue P1
    await ctx.create("entries", lesson({ classId: String(ctx.classB._id), slotId: ctx.p2._id })); // Ade, Year 8, Mon P2
    // Make Bisi take Year 8 maths (Mon P2) AND have her English elsewhere at Mon P2? Create genuine clash:
    await ctx.create("entries", lesson({ subjectId: String(ctx.english._id), slotId: ctx.p2._id })); // Bisi, Year 7, Mon P2
    await Class.updateOne(
      { _id: ctx.classB._id, "subjects.subject": ctx.maths._id },
      { $set: { "subjects.$.teacher": ctx.bisi.staff._id } } // Bisi now also teaches Year 8 maths at Mon P2
    );
    const res = await api().get(`/api/timetable/clashes?termId=${ctx.t1._id}`).set(ctx.admin.h);
    expect(res.body.data.clashes).toHaveLength(1);
    expect(res.body.data.clashes[0]).toMatchObject({ teacher: "Bisi Teacher", day: "Monday", period: "Period 2" });
  });
});

describe("week views and privacy", () => {
  async function seedStudent(parentUser, klass, n) {
    const user = await createUser(ROLES.STUDENT);
    return { user, student: await Student.create({
      user: user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "male", class: klass._id,
      yearGroup: klass.yearGroup, guardians: [{ parent: parentUser._id }],
    }) };
  }

  it("shows a student their own class, a parent their child, and nobody else's", async () => {
    await ctx.create("entries", lesson());
    const parent = await authed(ROLES.PARENT);
    const stranger = await authed(ROLES.PARENT);
    const { user, student } = await seedStudent(parent.user, ctx.classA, 1);
    const { token } = await loginAs(user);

    const mine = await api().get("/api/timetable/week?mine=true").set(bearer(token));
    expect(mine.body.data.days[0].lessons[0].subject.name).toBe("Mathematics");

    const kid = await api().get(`/api/timetable/week?studentId=${student._id}`).set(parent.h);
    expect(kid.status).toBe(200);
    expect(kid.body.data.days[0].lessons).toHaveLength(1);

    expect((await api().get(`/api/timetable/week?studentId=${student._id}`).set(stranger.h)).status).toBe(403);
    expect((await api().get(`/api/timetable/week?classId=${ctx.classA._id}`).set(parent.h)).status).toBe(403);
  });

  it("lets a teacher see their own timetable and classes they teach, not others", async () => {
    await ctx.create("entries", lesson());
    const own = await api().get(`/api/timetable/week?teacherId=${ctx.ade.staff._id}`).set(bearer(ctx.ade.token));
    expect(own.status).toBe(200);
    const other = await api().get(`/api/timetable/week?teacherId=${ctx.ade.staff._id}`).set(bearer(ctx.bisi.token));
    expect(other.status).toBe(403);
    const cls = await api().get(`/api/timetable/week?classId=${ctx.classB._id}`).set(bearer(ctx.bisi.token));
    expect(cls.status).toBe(403); // Bisi teaches nothing in Year 8 Blue
  });

  it("leaves holiday weeks empty instead of inventing lessons", async () => {
    await ctx.create("entries", lesson());
    const holiday = new Date(Date.now() + 75 * DAY).toISOString().slice(0, 10); // between Term 1 and Term 2
    const res = await api().get(`/api/timetable/week?classId=${ctx.classA._id}&weekOf=${holiday}`).set(ctx.admin.h);
    expect(res.body.data.days.every((d) => d.lessons.length === 0 && d.term === null)).toBe(true);
  });
});

describe("cover (substitutions)", () => {
  async function monday() {
    const week = await api().get(`/api/timetable/week?classId=${ctx.classA._id}`).set(ctx.admin.h);
    return week.body.data.days[0].date; // Monday of this week (inside Term 1)
  }

  it("arranges cover; the substitute sees it and the original shows who covers", async () => {
    const entry = (await ctx.create("entries", lesson())).body.data.lesson;
    const date = await monday();
    const res = await ctx.create("substitutions", { entryId: entry.entryId, date, substituteId: ctx.bisi.staff._id, reason: "Sick leave" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);

    const bisiWeek = await api().get("/api/timetable/week?mine=true").set(bearer(ctx.bisi.token));
    const covering = bisiWeek.body.data.days[0].lessons[0];
    expect(covering.subject.name).toBe("Mathematics");
    expect(covering.cover.substitute.name).toBe("Bisi Teacher");

    const adeWeek = await api().get("/api/timetable/week?mine=true").set(bearer(ctx.ade.token));
    expect(adeWeek.body.data.days[0].lessons[0].cover.reason).toBe("Sick leave");
  });

  it("refuses cover on the wrong weekday, a busy substitute, or the same teacher", async () => {
    const entry = (await ctx.create("entries", lesson())).body.data.lesson; // Monday P1
    await ctx.create("entries", lesson({ subjectId: String(ctx.english._id), slotId: ctx.p1._id, dayOfWeek: 1, classId: String(ctx.classA._id) }))
      .then((r) => expect(r.status).toBe(409)); // sanity: class already booked
    const date = await monday();

    const tuesday = new Date(new Date(date).getTime() + DAY).toISOString().slice(0, 10);
    expect((await ctx.create("substitutions", { entryId: entry.entryId, date: tuesday, substituteId: ctx.bisi.staff._id })).status).toBe(400);
    expect((await ctx.create("substitutions", { entryId: entry.entryId, date, substituteId: ctx.ade.staff._id })).status).toBe(400);

    // Make Bisi busy at Monday P1 by teaching Year 8 English... (needs a teacher): give Year 8 English to Bisi.
    await Class.updateOne({ _id: ctx.classB._id, "subjects.subject": ctx.english._id }, { $set: { "subjects.$.teacher": ctx.bisi.staff._id } });
    await ctx.create("entries", lesson({ classId: String(ctx.classB._id), subjectId: String(ctx.english._id) }));
    const busy = await ctx.create("substitutions", { entryId: entry.entryId, date, substituteId: ctx.bisi.staff._id });
    expect(busy.status).toBe(409);
    expect(busy.body.message).toMatch(/Bisi Teacher is already teaching/);
  });

  it("removing cover restores the normal timetable", async () => {
    const entry = (await ctx.create("entries", lesson())).body.data.lesson;
    const date = await monday();
    const sub = (await ctx.create("substitutions", { entryId: entry.entryId, date, substituteId: ctx.bisi.staff._id })).body.data.substitution;
    await api().delete(`/api/timetable/substitutions/${sub._id}`).set(ctx.admin.h);
    const bisiWeek = await api().get("/api/timetable/week?mine=true").set(bearer(ctx.bisi.token));
    expect(bisiWeek.body.data.days.flatMap((d) => d.lessons)).toHaveLength(0);
  });

  it("lists who is free at a period", async () => {
    await ctx.create("entries", lesson({ roomId: ctx.r1._id }));
    const res = await api().get(`/api/timetable/free?termId=${ctx.t1._id}&dayOfWeek=1&slotId=${ctx.p1._id}`).set(ctx.admin.h);
    const names = res.body.data.teachers.map((t) => t.name);
    expect(names).toContain("Bisi Teacher");
    expect(names).not.toContain("Ade Teacher");
    expect(res.body.data.rooms.map((r) => r.name)).toEqual(["Lab 1"]);
  });
});

describe("copy a term's timetable", () => {
  it("copies lessons into a new term of the same year, skipping nothing that fits", async () => {
    await ctx.create("entries", lesson());
    await ctx.create("entries", lesson({ classId: String(ctx.classB._id), slotId: ctx.p2._id }));
    const res = await ctx.create("entries/copy", { fromTermId: String(ctx.t1._id), toTermId: String(ctx.t2._id) });
    expect(res.body.data.copied).toBe(2);
    const again = await ctx.create("entries/copy", { fromTermId: String(ctx.t1._id), toTermId: String(ctx.t2._id) });
    expect(again.body.data.copied).toBe(0);
    expect(again.body.data.skipped).toHaveLength(2);
  });
});
