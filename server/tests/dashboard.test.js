import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Student from "../models/Student.js";
import Attendance from "../models/Attendance.js";
import Invoice from "../models/Invoice.js";
import User from "../models/User.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

async function seedStudent(parent, n = 1, extra = {}) {
  const user = await createUser(ROLES.STUDENT);
  return Student.create({
    user: user._id,
    studentId: `STU-${String(n).padStart(4, "0")}`,
    dateOfBirth: new Date("2012-01-01"),
    gender: "female",
    yearGroup: "Year 9",
    guardians: [{ parent: parent._id, relationship: "Mother", isPrimary: true }],
    ...extra,
  });
}

async function get(user) {
  const { token } = await loginAs(user);
  return api().get("/api/dashboard").set(bearer(token));
}

describe("GET /api/dashboard", () => {
  it("requires authentication", async () => {
    expect((await api().get("/api/dashboard")).status).toBe(401);
  });

  it("gives an admin the leadership view with real counts and finance", async () => {
    const parent = await createUser(ROLES.PARENT);
    const s = await seedStudent(parent, 1);
    await seedStudent(parent, 2);
    const teacher = await createUser(ROLES.TEACHER);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    await Attendance.create({
      student: s._id,
      class: new mongoose.Types.ObjectId(),
      date: today,
      status: "present",
      markedBy: teacher._id,
    });

    const res = await get(await createUser(ROLES.ADMIN));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.kind).toBe("leadership");
    expect(d.students.active).toBe(2);
    expect(d.studentsByYearGroup).toEqual([{ label: "Year 9", count: 2 }]);
    expect(d.attendance.trend.length).toBe(1);
    expect(d.attendance.trend[0].rate).toBe(100);
    expect(d.admissions.pipeline.length).toBeGreaterThan(0);
    expect(d.finance).toBeDefined();
  });

  it("gives the accountant finance only, never student or staff data", async () => {
    const res = await get(await createUser(ROLES.ACCOUNTANT));
    expect(res.body.data.kind).toBe("accountant");
    expect(res.body.data.finance).toBeDefined();
    expect(res.body.data.students).toBeUndefined();
    expect(res.body.data.attendance).toBeUndefined();
  });

  it("never leaks finance to teachers", async () => {
    const res = await get(await createUser(ROLES.TEACHER));
    expect(res.body.data.kind).toBe("teacher");
    expect(JSON.stringify(res.body.data)).not.toContain("revenue");
    expect(res.body.data.finance).toBeUndefined();
  });

  it("shows a parent only their own children, with their outstanding fees", async () => {
    const parent = await createUser(ROLES.PARENT);
    const other = await createUser(ROLES.PARENT);
    const mine = await seedStudent(parent, 1);
    await seedStudent(other, 2);
    await Invoice.create({
      invoiceNumber: "INV-1",
      student: mine._id,
      academicYearId: new mongoose.Types.ObjectId(),
      academicYearLabel: "2026/2027",
      termId: new mongoose.Types.ObjectId(),
      termLabel: "Term 1",
      items: [{ name: "Tuition", amount: 500000 }],
      totalAmount: 500000,
      amountPaid: 200000,
      dueDate: new Date(Date.now() + 86_400_000),
    });

    const res = await get(parent);
    expect(res.body.data.kind).toBe("parent");
    expect(res.body.data.children).toHaveLength(1);
    expect(res.body.data.children[0].studentId).toBe("STU-0001");
    expect(res.body.data.children[0].outstandingFees).toBe(300000);
  });

  it("returns a student their own snapshot", async () => {
    const parent = await createUser(ROLES.PARENT);
    const s = await seedStudent(parent, 1);
    const studentUser = await User.findById(s.user);
    const res = await get(studentUser);
    expect(res.body.data.kind).toBe("student");
    expect(res.body.data.student.attendance.total).toBe(0);
  });

  it("falls back gracefully for roles with no dashboard data yet", async () => {
    const res = await get(await createUser(ROLES.LIBRARIAN));
    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe("generic");
  });
});
