import Student from "../models/Student.js";
import Attendance from "../models/Attendance.js";
import Assessment from "../models/Assessment.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Refund from "../models/Refund.js";
import LeaveRequest from "../models/LeaveRequest.js";
import PayrollRun from "../models/PayrollRun.js";
import { LEAVE_TYPES } from "../utils/leaveTypes.js";
import { approversToNotify } from "./leave.js";
import Application from "../models/Application.js";
import Assignment from "../models/Assignment.js";
import BehaviourRecord from "../models/BehaviourRecord.js";
import Subject from "../models/Subject.js";
import TimeSlot from "../models/TimeSlot.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { on } from "../utils/domainEvents.js";
import { classFamilyUserIds, familyUserIds, guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";
import { REGION } from "../config/region.js";
import { env } from "../config/env.js";
import { tt, localeFor, render } from "../utils/messages.js";

// Who gets told what, and when. Controllers announce events; this file turns them into
// notifications. Everything here is idempotent (dedupeKey), so a retry, a second click or
// a re-saved register can never message a family twice.

const dateLong = (d) => new Intl.DateTimeFormat(REGION.locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(d));
// Dates and money for the person reading, in their language.
const dayOf = (d) => (lang) => new Intl.DateTimeFormat(localeFor(lang), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(d));
const cash = (n, currency = env.DEFAULT_CURRENCY) => (lang) => new Intl.NumberFormat(localeFor(lang), { style: "currency", currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const money = (n, currency = env.DEFAULT_CURRENCY) => new Intl.NumberFormat(REGION.locale, { style: "currency", currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
const names = (s) => ({ first: s.user.firstName, full: `${s.user.firstName} ${s.user.lastName}` });

const withNames = (ids) => Student.find({ _id: { $in: ids } }).populate("user", "firstName lastName").select("user guardians.parent");

// ── Attendance ────────────────────────────────────────────────────────────────

on("attendance.marked", async ({ day, entries, previous }) => {
  const newlyAbsent = entries.filter((e) => e.status === "absent" && previous?.[e.studentId] !== "absent");
  if (newlyAbsent.length === 0) return;
  const students = await withNames(newlyAbsent.map((e) => e.studentId));
  for (const s of students) {
    const { first, full } = names(s);
    await notifySafe({
      users: s.guardians.map((g) => g.parent),
      category: "attendance",
      title: tt("{first} was marked absent today", { first }),
      body: tt("{full} was marked absent on {day}. If you weren't expecting this, please contact the school.", { full, day: dayOf(day) }),
      sms: tt("{first} was marked absent today. Please contact the school if this is unexpected.", { first }),
      link: "/dashboard/attendance",
      dedupeKey: `absent:${s._id}:${iso(day)}`,
    });
  }
});

on("lesson.attendance.marked", async ({ subjectId, slotId, day, entries, previous }) => {
  const newlyAbsent = entries.filter((e) => e.status === "absent" && previous?.[e.studentId] !== "absent");
  if (newlyAbsent.length === 0) return;
  // Only a "skipped lesson" if the student WAS in school that day.
  const inSchool = new Set(
    (await Attendance.find({ student: { $in: newlyAbsent.map((e) => e.studentId) }, date: day, status: { $in: ["present", "late"] } }).select("student"))
      .map((a) => String(a.student))
  );
  const targets = newlyAbsent.filter((e) => inSchool.has(String(e.studentId)));
  if (targets.length === 0) return;
  const [students, subject, slot] = await Promise.all([withNames(targets.map((e) => e.studentId)), Subject.findById(subjectId).select("name"), TimeSlot.findById(slotId)]);
  for (const s of students) {
    const { first, full } = names(s);
    await notifySafe({
      users: s.guardians.map((g) => g.parent),
      category: "attendance",
      title: tt("{first} missed {subject}", { first, subject: subject?.name ?? tt("a lesson") }),
      body: tt("{full} was in school on {day} but was marked absent from {subject}{slot}.", { full, day: dayOf(day), subject: subject?.name ?? tt("a lesson"), slot: slot ? ` (${slot.name}, ${slot.startTime})` : "" }),
      sms: tt("{first} was in school but missed {subject} today. Please check in with them.", { first, subject: subject?.name ?? tt("a lesson") }),
      link: "/dashboard/attendance",
      dedupeKey: `missed:${s._id}:${iso(day)}:${slotId}`,
    });
  }
});

// ── Results ───────────────────────────────────────────────────────────────────

on("results.published", async ({ assessmentId }) => {
  const a = await Assessment.findById(assessmentId).populate("subject", "name").populate("class", "name");
  if (!a) return;
  await notifySafe({
    users: await classFamilyUserIds(a.class._id),
    category: "results",
    title: tt("New results: {subject}", { subject: a.subject.name }),
    body: tt('Results for "{name}" ({subject}, {class}) are now available.', { name: a.name, subject: a.subject.name, class: a.class.name }),
    link: "/dashboard/results",
    dedupeKey: `results:${a._id}`,
  });
});

on("reportcard.published", async ({ studentId, termLabel, yearLabel }) => {
  const [s] = await withNames([studentId]);
  if (!s) return;
  const { first, full } = names(s);
  await notifySafe({
    users: await familyUserIds([studentId]),
    category: "results",
    title: tt("{first}'s report card is ready", { first }),
    body: tt("The {term} report card ({year}) for {full} has been published. You can read it and download a PDF.", { term: termLabel, year: yearLabel, full }),
    link: "/dashboard/results",
    dedupeKey: `report:${studentId}:${yearLabel}:${termLabel}`,
  });
});

// ── Fees ──────────────────────────────────────────────────────────────────────

on("invoice.issued", async ({ invoiceId }) => {
  const inv = await Invoice.findById(invoiceId);
  if (!inv) return;
  const [[s], settings] = await Promise.all([withNames([inv.student]), SchoolSettings.getSettings()]);
  if (!s) return;
  await notifySafe({
    users: await guardianUserIds([inv.student]),
    category: "fees",
    title: tt("New invoice {number}", { number: inv.invoiceNumber }),
    body: tt("An invoice of {amount} for {first}'s {term} fees is due on {day}.", { amount: cash(inv.totalAmount, settings.currency), first: names(s).first, term: inv.termLabel, day: dayOf(inv.dueDate) }),
    link: "/dashboard/fees",
    dedupeKey: `invoice:${inv._id}`,
  });
});

on("payment.recorded", async ({ paymentId }) => {
  const pay = await Payment.findById(paymentId);
  const inv = pay && (await Invoice.findById(pay.invoice));
  if (!pay || !inv) return;
  const settings = await SchoolSettings.getSettings();
  const balance = Math.max(inv.totalAmount - inv.amountPaid, 0);
  await notifySafe({
    users: await guardianUserIds([pay.student]),
    category: "fees",
    title: tt("Payment received: {amount}", { amount: cash(pay.amount, settings.currency) }),
    body: tt("Thank you. We received {amount} towards {number} (receipt {receipt}). {status}", {
      amount: cash(pay.amount, settings.currency), number: inv.invoiceNumber, receipt: pay.receiptNumber,
      status: balance > 0 ? tt("Remaining balance: {amount}.", { amount: cash(balance, settings.currency) }) : tt("This invoice is now fully paid."),
    }),
    link: "/dashboard/fees",
    dedupeKey: `payment:${pay._id}`,
  });
});

on("invoice.discounted", async ({ invoiceId, amount, reason }) => {
  const inv = await Invoice.findById(invoiceId);
  if (!inv) return;
  const settings = await SchoolSettings.getSettings();
  const balance = Math.max(inv.totalAmount - inv.amountPaid, 0);
  await notifySafe({
    users: await guardianUserIds([inv.student]),
    category: "fees",
    title: tt("Discount applied to {number}", { number: inv.invoiceNumber }),
    body: tt("{amount} was taken off {number} ({reason}). {status}", {
      amount: cash(amount, settings.currency), number: inv.invoiceNumber, reason,
      status: balance > 0 ? tt("The new balance is {amount}.", { amount: cash(balance, settings.currency) }) : tt("The invoice is now fully paid."),
    }),
    link: "/dashboard/fees",
    dedupeKey: `discount:${inv._id}:${Math.round(inv.discountAmount * 100)}`,
  });
});

on("invoice.planned", async ({ invoiceId, setAt }) => {
  const inv = await Invoice.findById(invoiceId);
  const parts = inv?.plan?.installments;
  if (!parts?.length) return;
  const settings = await SchoolSettings.getSettings();
  await notifySafe({
    users: await guardianUserIds([inv.student]),
    category: "fees",
    title: tt("Payment plan for {number}", { number: inv.invoiceNumber }),
    body: tt("{number} can now be paid in {count} instalments: {parts}.", {
      number: inv.invoiceNumber, count: parts.length,
      parts: (lang) => parts.map((p) => tt("{amount} by {day}", { amount: cash(p.amount, settings.currency), day: dayOf(p.dueDate) })).map((m) => render(m, lang)).join(", "),
    }),
    link: "/dashboard/fees",
    dedupeKey: `plan:${inv._id}:${new Date(setAt).getTime()}`,
  });
});

on("refund.recorded", async ({ refundId }) => {
  const refund = await Refund.findById(refundId);
  if (!refund?.student) return; // refunds of unreceipted payments go back to the payer by Paystack, no invoice to explain
  const settings = await SchoolSettings.getSettings();
  await notifySafe({
    users: await guardianUserIds([refund.student]),
    category: "fees",
    title: tt("Refund of {amount}", { amount: cash(refund.amount, settings.currency) }),
    body: tt("The school has refunded {amount} ({reason}).{note}", { amount: cash(refund.amount, settings.currency), reason: refund.reason, note: refund.method === "paystack" ? tt(" It can take a few working days to reach your bank.") : "" }),
    link: "/dashboard/fees",
    dedupeKey: `refund:${refund._id}`,
  });
});

// ── Staff leave ───────────────────────────────────────────────────────────────

const span = (r) => (r.startDate.getTime() === r.endDate.getTime() ? dateLong(r.startDate) : `${dateLong(r.startDate)} to ${dateLong(r.endDate)}`);
const populateLeave = (id) => LeaveRequest.findById(id).populate({ path: "staff", select: "user", populate: { path: "user", select: "firstName lastName" } });

on("leave.requested", async ({ requestId }) => {
  const r = await populateLeave(requestId);
  if (!r) return;
  const name = `${r.staff.user.firstName} ${r.staff.user.lastName}`;
  await notifySafe({
    users: await approversToNotify(r.user),
    category: "leave",
    title: `Leave request from ${name}`,
    body: `${name} has asked for ${LEAVE_TYPES[r.type].label.toLowerCase()}, ${span(r)} (${r.days.length} working day${r.days.length === 1 ? "" : "s"}).${r.reason ? ` "${r.reason}"` : ""}`,
    link: "/dashboard/leave?tab=approvals",
    dedupeKey: `leave-request:${r._id}`,
  });
});

on("leave.decided", async ({ requestId }) => {
  const r = await populateLeave(requestId);
  if (!r) return;
  const ok = r.status === "approved";
  await notifySafe({
    users: [r.user],
    category: "leave",
    title: ok ? "Your leave was approved" : "Your leave request was declined",
    body: `${LEAVE_TYPES[r.type].label}, ${span(r)}: ${ok ? "approved" : "declined"}.${r.decisionNote ? ` ${r.decisionNote}` : ""}`,
    link: "/dashboard/leave",
    dedupeKey: `leave-decided:${r._id}`,
  });
});

on("leave.revoked", async ({ requestId, wasApproved }) => {
  const r = await populateLeave(requestId);
  if (!r) return;
  await notifySafe({
    users: [r.user],
    category: "leave",
    title: wasApproved ? "Your approved leave was cancelled" : "Your leave request was cancelled",
    body: `${LEAVE_TYPES[r.type].label}, ${span(r)}.${r.decisionNote ? ` ${r.decisionNote}` : ""}`,
    link: "/dashboard/leave",
    dedupeKey: `leave-revoked:${r._id}`,
  });
});

// ── Payroll ───────────────────────────────────────────────────────────────────

on("payroll.approved", async ({ runId }) => {
  const run = await PayrollRun.findById(runId).select("period lines.user");
  if (!run) return;
  const [y, m] = run.period.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(REGION.locale, { month: "long", year: "numeric", timeZone: "UTC" });
  // Deliberately says nothing about amounts: notifications can be read over a shoulder or in a mail preview.
  await notifySafe({
    users: run.lines.map((l) => l.user),
    category: "payroll",
    title: `Your ${month} payslip is ready`,
    body: "You can view and download it from the Payslips page.",
    link: "/dashboard/payslips",
    dedupeKey: `payslip:${run.period}`,
  });
});

// ── Admissions ────────────────────────────────────────────────────────────────

const APPLICATION_MESSAGES = {
  submitted: ["Application received", "We've received {child}'s application and will be in touch soon."],
  under_review: ["Your application is under review", "{child}'s application is now being reviewed by our admissions team."],
  documents_required: ["We need more documents", "Some documents for {child}'s application are still missing. Please upload them in the portal."],
  interview_scheduled: ["Interview scheduled", "An interview has been scheduled for {child}. Open the application to see the date and time."],
  assessment_scheduled: ["Entrance assessment scheduled", "An entrance assessment has been scheduled for {child}. Open the application for details."],
  accepted: ["An offer of a place", "Good news: {child} has been offered a place. Please open the application to accept the offer."],
  waitlisted: ["Application update", "{child}'s application has been placed on our waiting list. We'll contact you if a place opens."],
  rejected: ["Application update", "Thank you for applying. We're sorry we can't offer {child} a place this time. Open the application for details."],
  enrolled: ["Welcome!", "{child} is now enrolled. We're delighted to welcome your family."],
};

on("application.status", async ({ applicationId, status }) => {
  const make = APPLICATION_MESSAGES[status];
  if (!make) return; // draft / withdrawn are the applicant's own actions
  const app = await Application.findById(applicationId).select("applicant studentFirstName studentLastName");
  if (!app) return;
  const child = `${app.studentFirstName} ${app.studentLastName}`;
  await notifySafe({ users: [app.applicant], category: "admissions", title: tt(make[0]), body: tt(make[1], { child }), link: "/dashboard/admissions", dedupeKey: `app:${app._id}:${status}` });
});

// ── Homework and behaviour ────────────────────────────────────────────────────

on("assignment.created", async ({ assignmentId }) => {
  const a = await Assignment.findById(assignmentId).populate("subject", "name").populate("class", "name");
  if (!a) return;
  await notifySafe({
    users: await classFamilyUserIds(a.class._id),
    category: "assignments",
    title: tt("New homework: {title}", { title: a.title }),
    body: tt("{subject} · {class}. Due {day}.", { subject: a.subject.name, class: a.class.name, day: dayOf(a.dueDate) }),
    link: "/dashboard/assignments",
    dedupeKey: `assignment:${a._id}`,
  });
});

on("behaviour.recorded", async ({ recordId }) => {
  const r = await BehaviourRecord.findById(recordId);
  if (!r || r.staffOnly) return; // staff-only notes never leave the staff
  const [s] = await withNames([r.student]);
  if (!s) return;
  const { first } = names(s);
  await notifySafe({
    users: await guardianUserIds([r.student]),
    category: "behaviour",
    title: r.kind === "merit" ? tt("{first} earned a merit", { first }) : tt("A {kind} was recorded for {first}", { kind: r.kind, first }),
    body: r.description,
    link: `/dashboard/students/${r.student}`,
    dedupeKey: `behaviour:${r._id}`,
  });
});
