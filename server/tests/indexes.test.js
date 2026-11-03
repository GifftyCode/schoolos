import { describe, it, expect, beforeAll } from "vitest";
import mongoose from "mongoose";
import Student from "../models/Student.js";
import Attendance from "../models/Attendance.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Result from "../models/Result.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import Message from "../models/Message.js";
import AuditLog from "../models/AuditLog.js";
import Loan from "../models/Loan.js";
import Exeat from "../models/Exeat.js";
import ClinicVisit from "../models/ClinicVisit.js";
import LeaveRequest from "../models/LeaveRequest.js";
import Announcement from "../models/Announcement.js";
import NewsPost from "../models/NewsPost.js";
import Enquiry from "../models/Enquiry.js";
import StockMovement from "../models/StockMovement.js";

const id = () => new mongoose.Types.ObjectId();

/** Every stage name in the winning plan, so we can tell an index lookup from a full scan. */
function stages(plan) {
  const out = [];
  const walk = (s) => { if (!s) return; out.push(s.stage); walk(s.inputStage); (s.inputStages ?? []).forEach(walk); walk(s.queryPlan); };
  walk(plan.queryPlanner.winningPlan);
  return out;
}

// The questions the app asks all day. If one of these ever turns into a full collection scan, the page behind it
// stays fast on a demo database and quietly slows to a crawl in a real school. This fails the build instead.
const HOT = [
  ["students by status and year group", () => Student.find({ status: "active", yearGroup: "Year 7" })],
  ["a class's register for a date range", () => Attendance.find({ class: id(), date: { $gte: new Date() } })],
  ["school-wide attendance by date", () => Attendance.find({ date: { $gte: new Date() } })],
  ["a student's invoices, newest first", () => Invoice.find({ student: id() }).sort({ createdAt: -1 })],
  ["overdue invoices", () => Invoice.find({ status: "overdue", dueDate: { $lt: new Date() } })],
  ["invoices for a term", () => Invoice.find({ termId: id(), status: { $ne: "cancelled" } })],
  ["a student's payments", () => Payment.find({ student: id() }).sort({ paidAt: -1 })],
  ["payments by date", () => Payment.find({ paidAt: { $gte: new Date() } })],
  ["a student's results", () => Result.find({ student: id() })],
  ["a person's notifications", () => Notification.find({ user: id(), inApp: true }).sort({ createdAt: -1 })],
  ["a person's unread notifications", () => Notification.find({ user: id(), readAt: null })],
  ["the outbox queue", () => Delivery.find({ status: "pending", nextAttemptAt: { $lte: new Date() } })],
  ["a conversation's messages", () => Message.find({ conversation: id() }).sort({ createdAt: -1 })],
  ["the audit trail by area", () => AuditLog.find({ category: "finance" }).sort({ createdAt: -1 })],
  ["the audit trail for a person", () => AuditLog.find({ actor: id() }).sort({ createdAt: -1 })],
  ["a borrower's open loans", () => Loan.find({ borrower: id(), returnedAt: null })],
  ["a child's exeats", () => Exeat.find({ student: id(), status: "pending" })],
  ["overdue exeats", () => Exeat.find({ status: "out", returnBy: { $lt: new Date() } })],
  ["a child's clinic visits", () => ClinicVisit.find({ student: id() }).sort({ visitedAt: -1 })],
  ["pending leave requests", () => LeaveRequest.find({ status: "pending" })],
  ["announcements feed", () => Announcement.find({ status: "published" }).sort({ sortAt: -1 })],
  ["published news", () => NewsPost.find({ status: "published" }).sort({ publishedAt: -1 })],
  ["a news post by address", () => NewsPost.findOne({ slug: "x", status: "published" })],
  ["new enquiries", () => Enquiry.find({ status: "new" }).sort({ createdAt: -1 })],
  ["a stock item's movements", () => StockMovement.find({ item: id() }).sort({ at: -1 })],
];

beforeAll(async () => {
  await Promise.all([Student, Attendance, Invoice, Payment, Result, Notification, Delivery, Message, AuditLog, Loan, Exeat, ClinicVisit, LeaveRequest, Announcement, NewsPost, Enquiry, StockMovement].map((m) => m.syncIndexes()));
});

describe("hot queries use an index", () => {
  it.each(HOT)("%s", async (_, build) => {
    const plan = await build().explain("queryPlanner");
    const s = stages(plan);
    expect(s, `plan was ${s.join(" > ")}`).not.toContain("COLLSCAN");
    expect(s).toContain("IXSCAN");
  });
});
