import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import Application from "../models/Application.js";
import Attendance from "../models/Attendance.js";
import Class from "../models/Class.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import { auditIdle } from "../services/audit.js";
import AuditLog from "../models/AuditLog.js";
import { parseCsv } from "../utils/csv.js";
import { schoolToday } from "../utils/schoolDate.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const oid = () => new mongoose.Types.ObjectId();
const DAY = 86_400_000;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const get = (u, id, qs = "") => api().get(`/api/reports/${id}.csv${qs}`).set(u.h);
const table = (res) => parseCsv(res.text);

beforeEach(async () => {
  ctx = { admin: await as(ROLES.ADMIN), principal: await as(ROLES.PRINCIPAL), accountant: await as(ROLES.ACCOUNTANT), officer: await as(ROLES.ADMISSIONS_OFFICER), hr: await as(ROLES.HR_MANAGER), teacher: await as(ROLES.TEACHER), parent: await as(ROLES.PARENT) };
  const mum = await createUser(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze", email: "ngozi@example.com", phone: "0803 555 0101" });
  const klass = await Class.create({ name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: oid(), academicYearLabel: "2026/2027" });
  const mk = async (n, first, yg, extra = {}) => {
    const u = await createUser(ROLES.STUDENT, { firstName: first, lastName: "Eze" });
    return Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-05-17"), gender: "female", yearGroup: yg, class: klass._id, guardians: [{ parent: mum._id, isPrimary: true }], ...extra });
  };
  ctx.ada = await mk(1, "Ada", "Year 7");
  ctx.bola = await mk(2, "Bola", "Year 10", { boardingStatus: "boarding" });
  ctx.old = await mk(3, "Old", "Year 12", { status: "graduated" });
  ctx.klass = klass;
  const inv = (n, s, total, paid, status, due) => Invoice.create({ invoiceNumber: `INV-${n}`, student: s._id, academicYearId: oid(), academicYearLabel: "2026/2027", termId: oid(), termLabel: "Term 1", items: [{ name: "Tuition", amount: total }], totalAmount: total, amountPaid: paid, status, dueDate: new Date(Date.now() + due * DAY) });
  ctx.i1 = await inv(1, ctx.ada, 100000, 40000, "partially_paid", -10);
  await inv(2, ctx.bola, 300000, 0, "unpaid", 15);
  await inv(3, ctx.old, 50000, 50000, "paid", -30);
  await Payment.create({ receiptNumber: "R-1", invoice: ctx.i1._id, student: ctx.ada._id, amount: 40000, method: "bank_transfer", reference: "TRF-9", refundedAmount: 5000, paidAt: new Date(Date.now() - 3 * DAY), recordedBy: ctx.accountant.user._id });
  await Payment.create({ receiptNumber: "R-0", invoice: ctx.i1._id, student: ctx.ada._id, amount: 1000, method: "cash", paidAt: new Date(Date.now() - 200 * DAY), recordedBy: ctx.accountant.user._id });
  const today = schoolToday();
  for (const [d, st] of [[0, "present"], [1, "late"], [2, "absent"]]) await Attendance.create({ student: ctx.ada._id, class: klass._id, date: new Date(today.getTime() - d * DAY), status: st, markedBy: ctx.admin.user._id });
  await Staff.create({ user: ctx.teacher.user._id, staffId: "STF-1", department: "Sciences", jobTitle: "Chemistry teacher", employmentType: "full_time", status: "active" });
  const ex = await createUser(ROLES.LIBRARIAN);
  await Staff.create({ user: ex._id, staffId: "STF-2", status: "inactive" });
  await Application.create({ applicant: mum._id, studentFirstName: "Chi", studentLastName: "Obi", dateOfBirth: new Date("2014-01-01"), gender: "male", yearGroupApplyingFor: "Year 6", status: "submitted", submittedAt: new Date(Date.now() - 5 * DAY) });
});

describe("who can download what", () => {
  it("lists only the reports a role may use", async () => {
    const ids = async (u) => (await api().get("/api/reports").set(u.h)).body.data.reports.map((r) => r.id);
    expect(await ids(ctx.admin)).toEqual(["students", "arrears", "payments", "attendance", "staff", "admissions"]);
    expect(await ids(ctx.accountant)).toEqual(["arrears", "payments"]);
    expect(await ids(ctx.hr)).toEqual(["staff"]);
    expect(await ids(ctx.officer)).toEqual(["students", "admissions"]);
    expect(await ids(ctx.teacher)).toEqual([]);
    expect(await ids(ctx.parent)).toEqual([]);
  });
  it("refuses a report the role isn't allowed, even by typing the address", async () => {
    expect((await get(ctx.accountant, "students")).status).toBe(403);
    expect((await get(ctx.hr, "arrears")).status).toBe(403);
    expect((await get(ctx.teacher, "staff")).status).toBe(403);
    expect((await get(ctx.parent, "students")).status).toBe(403);
    expect((await get(ctx.admin, "nope")).status).toBe(404);
    expect((await api().get("/api/reports/students.csv")).status).toBe(401);
  });
});

describe("the reports", () => {
  it("student register: current students by default, with the guardian's details, in natural year order", async () => {
    const res = await get(ctx.officer, "students");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename="students-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(res.headers["cache-control"]).toBe("no-store");
    const [head, ...rows] = table(res);
    expect(head.slice(0, 5)).toEqual(["Student ID", "Name", "Gender", "Date of birth", "Year group"]);
    expect(rows.map((r) => r[1])).toEqual(["Ada Eze", "Bola Eze"]); // graduated student left out, Year 7 before Year 10
    expect(rows[0]).toEqual(expect.arrayContaining(["2013-05-17", "Year 7", "Year 7 Gold", "Ngozi Eze", "ngozi@example.com", "0803 555 0101"]));
    expect(rows[1]).toContain("boarding");
    expect(table(await get(ctx.officer, "students", "?status=")).length).toBe(4); // everyone: header + 3
    expect(table(await get(ctx.officer, "students", "?status=graduated")).slice(1).map((r) => r[1])).toEqual(["Old Eze"]);
    expect(table(await get(ctx.officer, "students", "?yearGroup=Year%2010")).slice(1).map((r) => r[1])).toEqual(["Bola Eze"]);
  });

  it("fee arrears: unpaid balances, largest first, with days late and who to call", async () => {
    const rows = table(await get(ctx.accountant, "arrears")).slice(1);
    expect(rows.map((r) => r[0])).toEqual(["INV-2", "INV-1"]); // paid invoice excluded; bigger balance first
    expect(rows[1]).toEqual(["INV-1", "STU-1", "Ada Eze", "Year 7", "2026/2027 Term 1", "100000", "40000", "60000", expect.any(String), "10", "Ngozi Eze", "ngozi@example.com", "0803 555 0101"]);
    expect(table(await get(ctx.accountant, "arrears", "?overdueOnly=1")).slice(1).map((r) => r[0])).toEqual(["INV-1"]);
    expect(table(await get(ctx.accountant, "arrears", "?minBalance=100000")).slice(1).map((r) => r[0])).toEqual(["INV-2"]);
  });

  it("payments: only the chosen dates, with refunds and who recorded them", async () => {
    const rows = table(await get(ctx.accountant, "payments")).slice(1); // default: last 30 days
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(["R-1", expect.any(String), "STU-1", "Ada Eze", "INV-1", "40000", "5000", "bank transfer", "TRF-9", expect.stringContaining("Test")]);
    const from = new Date(Date.now() - 250 * DAY).toISOString().slice(0, 10);
    expect(table(await get(ctx.accountant, "payments", `?from=${from}`)).slice(1).map((r) => r[0])).toEqual(["R-0", "R-1"]);
    expect((await get(ctx.accountant, "payments", "?from=2026-12-01&to=2026-01-01")).status).toBe(400);
    expect((await get(ctx.accountant, "payments", "?from=2020-01-01&to=2026-01-01")).status).toBe(400);
  });

  it("attendance by class: counts and the rate, late counted as attended", async () => {
    const [head, row] = table(await get(ctx.principal, "attendance"));
    expect(head[7]).toBe("Attendance rate %");
    expect(row).toEqual(["Year 7 Gold", "Year 7", "3", "1", "1", "1", "0", "66.7"]);
  });

  it("staff directory and admissions", async () => {
    const staff = table(await get(ctx.hr, "staff")).slice(1);
    expect(staff.map((r) => r[0])).toEqual(["STF-1"]);
    expect(staff[0]).toEqual(expect.arrayContaining(["teacher", "Sciences", "Chemistry teacher", "full time"]));
    expect(table(await get(ctx.hr, "staff", "?status=")).slice(1).map((r) => r[0])).toEqual(["STF-1", "STF-2"]);
    const apps = table(await get(ctx.officer, "admissions")).slice(1);
    expect(apps).toHaveLength(1);
    expect(apps[0]).toEqual(expect.arrayContaining(["Chi Obi", "Year 6", "submitted", "Ngozi Eze", "ngozi@example.com"]));
  });

  it("never lets a cell run as a spreadsheet formula", async () => {
    await createUser(ROLES.STUDENT, { firstName: "=HYPERLINK(\"http://evil\")", lastName: "X", email: "evil@students.school.local" }).then((u) => Student.create({ user: u._id, studentId: "STU-9", dateOfBirth: new Date("2013-01-01"), gender: "male", yearGroup: "Year 7", guardians: [{ parent: ctx.parent.user._id }] }));
    const res = await get(ctx.officer, "students");
    expect(res.text).toContain("'=HYPERLINK");
    expect(res.text).not.toMatch(/(^|,)=HYPERLINK/m);
  });

  it("is recorded in the audit trail as a download", async () => {
    await get(ctx.officer, "students");
    await auditIdle();
    expect(await AuditLog.countDocuments({ kind: "access", action: "GET /api/reports/students.csv", actor: ctx.officer.user._id })).toBe(1);
  });
});
