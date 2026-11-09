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

  it("gives every role a real home screen, with nothing left on the placeholder", async () => {
    const kinds = {};
    for (const role of Object.values(ROLES)) {
      const res = await get(await createUser(role));
      expect(res.status, role).toBe(200);
      kinds[role] = res.body.data.kind;
    }
    expect(Object.values(kinds)).not.toContain("generic");
    expect([kinds.librarian, kinds.nurse, kinds.storekeeper, kinds.transport_manager, kinds.gate_officer]).toEqual(["library", "clinic", "stores", "transport", "gate"]);
  });
});

describe("GET /api/dashboard: department homes", () => {
  const home = async (role) => (await get(await createUser(role))).body.data;

  it("library: loans out, what's overdue, fines and reservations ready", async () => {
    const d = await home(ROLES.LIBRARIAN);
    expect(d.library).toEqual({ titles: 0, copies: 0, onLoan: 0, overdue: 0, dueToday: 0, unpaidFines: 0, reservations: 0, readyForPickup: 0 });
    const Book = (await import("../models/Book.js")).default;
    const BookCopy = (await import("../models/BookCopy.js")).default;
    const Loan = (await import("../models/Loan.js")).default;
    const book = await Book.create({ title: "Things Fall Apart", authors: ["Chinua Achebe"] });
    const copy = await BookCopy.create({ book: book._id, barcode: "B-1", status: "on_loan" });
    const borrower = await createUser(ROLES.STUDENT);
    await Loan.create({ copy: copy._id, book: book._id, borrower: borrower._id, issuedBy: borrower._id, dueDate: new Date(Date.now() - 3 * 86_400_000) });
    const after = (await home(ROLES.LIBRARIAN)).library;
    expect([after.titles, after.copies, after.onLoan, after.overdue]).toEqual([1, 1, 1, 1]);
  });

  it("sick bay: visits today and this week, and medicine needing attention", async () => {
    const d = await home(ROLES.NURSE);
    expect(d.clinic).toMatchObject({ visitsToday: 0, visitsThisWeek: 0, sentHomeToday: 0, stockAlerts: 0, alerts: [] });
    const ClinicStockItem = (await import("../models/ClinicStockItem.js")).default;
    await ClinicStockItem.create({ name: "Paracetamol", unit: "tablets", quantity: 5, reorderLevel: 20 });
    const after = (await home(ROLES.NURSE)).clinic;
    expect(after.stockAlerts).toBe(1);
    expect(after.alerts[0]).toMatchObject({ name: "Paracetamol", kind: "low" });
  });

  it("stores: items, low stock and waiting requests", async () => {
    const d = (await home(ROLES.STOREKEEPER)).stores;
    expect(d).toMatchObject({ items: 0, lowStock: 0, pendingRequests: 0, warrantyExpiring: 0, low: [], warranties: [] });
    const InventoryItem = (await import("../models/InventoryItem.js")).default;
    await InventoryItem.create({ name: "Chalk", sku: "CHK-1", unit: "boxes", quantity: 2, reorderLevel: 10, unitCost: 500 });
    const after = (await home(ROLES.STOREKEEPER)).stores;
    expect([after.items, after.lowStock, after.stockValue]).toEqual([1, 1, 1000]);
    expect(after.low[0]).toMatchObject({ name: "Chalk", quantity: 2 });
  });

  it("school bus: vehicles, routes, seats used, and today's trips", async () => {
    const d = (await home(ROLES.TRANSPORT_MANAGER)).transport;
    expect(d).toMatchObject({ vehicles: 0, routes: 0, seats: 0, expiring: 0, needsAttention: 0, today: [] });
    const TransportRoute = (await import("../models/TransportRoute.js")).default;
    await TransportRoute.create({ name: "Lekki Route", active: true });
    const after = (await home(ROLES.TRANSPORT_MANAGER)).transport;
    expect([after.routes, after.needsAttention]).toEqual([1, 1]); // no vehicle or driver yet
  });

  it("each department's home is for that department only", async () => {
    expect((await home(ROLES.LIBRARIAN)).clinic).toBeUndefined();
    expect((await home(ROLES.NURSE)).library).toBeUndefined();
    expect((await home(ROLES.TEACHER)).stores).toBeUndefined();
  });
});

describe("GET /api/dashboard — today's lessons", () => {
  it("includes the timetable for a teacher and for a student's class", async () => {
    const { default: SchoolSettings } = await import("../models/SchoolSettings.js");
    const { default: Subject } = await import("../models/Subject.js");
    const { default: Staff } = await import("../models/Staff.js");
    const { default: Class } = await import("../models/Class.js");
    const { default: TimeSlot } = await import("../models/TimeSlot.js");
    const { default: TimetableEntry } = await import("../models/TimetableEntry.js");

    const settings = await SchoolSettings.getSettings();
    const now = Date.now();
    settings.academicYears.push({
      label: "2026/2027", startDate: new Date(now - 60 * 86400000), endDate: new Date(now + 200 * 86400000), isCurrent: true,
      terms: [{ name: "Term 1", startDate: new Date(now - 30 * 86400000), endDate: new Date(now + 60 * 86400000) }],
    });
    await settings.save();
    const year = settings.academicYears[0];

    const teacherUser = await createUser(ROLES.TEACHER, { firstName: "Tunde", lastName: "Ade" });
    const staff = await Staff.create({ user: teacherUser._id, staffId: "STF-1" });
    const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
    const klass = await Class.create({
      name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label,
      subjects: [{ subject: maths._id, teacher: staff._id }],
    });
    const slot = await TimeSlot.create({ name: "Period 1", startTime: "08:00", endTime: "08:40" });

    // Schedule the lesson for whichever weekday today is (Mon–Fri); skip assertions on weekends.
    const dow = new Date().getUTCDay();
    const today = dow === 0 ? 7 : dow;
    if (today <= 5) {
      await TimetableEntry.create({
        academicYearId: year._id, termId: year.terms[0]._id, class: klass._id,
        subject: maths._id, slot: slot._id, dayOfWeek: today,
      });
    }

    const parent = await createUser(ROLES.PARENT);
    const student = await seedStudent(parent, 1, { class: klass._id });

    const t = await get(teacherUser);
    const p = await get(parent);
    if (today <= 5) {
      expect(t.body.data.teacher.lessonsToday).toHaveLength(1);
      expect(t.body.data.teacher.lessonsToday[0]).toMatchObject({ subject: "Mathematics", start: "08:00", className: "Year 7 Gold" });
      expect(p.body.data.children[0].lessonsToday).toHaveLength(1);
    } else {
      expect(t.body.data.teacher.lessonsToday).toEqual([]);
      expect(p.body.data.children[0].lessonsToday).toEqual([]);
    }
    expect(student.class).toBeDefined();
  });
});

describe("GET /api/dashboard: the gate's home", () => {
  it("counts who is on site, who is expected, and collections by people not on the list", async () => {
    const Visitor = (await import("../models/Visitor.js")).default;
    const gate = await createUser(ROLES.GATE_OFFICER);
    const now = new Date();
    await Visitor.create({ name: "A", purpose: "meeting", status: "on_site", checkedInAt: now, badge: "V-1" });
    await Visitor.create({ name: "B", purpose: "meeting", status: "on_site", checkedInAt: new Date(now.getTime() - 3 * 864e5), badge: "V-2" }); // from an earlier day
    await Visitor.create({ name: "C", purpose: "meeting", status: "left", checkedInAt: now, checkedOutAt: now });
    await Visitor.create({ name: "D", purpose: "collect_student", status: "left", collectorVerified: false, checkedInAt: now, checkedOutAt: now });
    await Visitor.create({ name: "E", purpose: "delivery", status: "expected", expectedAt: new Date(now.getTime() + 60_000) });
    const d = (await get(gate)).body.data;
    expect(d.kind).toBe("gate");
    expect(d.gate).toMatchObject({ onSite: 2, leftToday: 2, unlisted: 1, stale: 1 });
    expect(d.gate.expected).toBeGreaterThanOrEqual(0);
  });
});
