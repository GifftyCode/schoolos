import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import StudentDocument from "../models/StudentDocument.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import Result from "../models/Result.js";
import Attendance from "../models/Attendance.js";
import ReportCard from "../models/ReportCard.js";
import ClinicVisit from "../models/ClinicVisit.js";
import Exeat from "../models/Exeat.js";
import LeaveRequest from "../models/LeaveRequest.js";
import Loan from "../models/Loan.js";
import Application from "../models/Application.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import NotificationPreference from "../models/NotificationPreference.js";
import AuditLog from "../models/AuditLog.js";
import ErasureRequest from "../models/ErasureRequest.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { deleteStored } from "./storage.js";
import { notifySafe } from "./notifications.js";

export const PRIVACY_ADMINS = [ROLES.SUPER_ADMIN, ROLES.ADMIN];
const sid = (x) => String(x?._id ?? x);
const isPrivacyAdmin = (u) => PRIVACY_ADMINS.includes(u.role);
const name = (u) => `${u.firstName} ${u.lastName}`.trim();

/** Students whose records this person is the guardian of. */
const childrenOf = (userId) => Student.find({ "guardians.parent": userId }).populate("user", "firstName lastName");

/** Who may export or ask for erasure of this account: the person, their child's guardian, or a privacy admin. */
export async function assertCanActFor(actor, subject) {
  if (sid(actor) === sid(subject) || isPrivacyAdmin(actor)) return;
  if (await Student.exists({ user: subject._id ?? subject, "guardians.parent": actor._id })) return;
  throw ApiError.forbidden("You can only do this for yourself or your own child.");
}

const clean = (doc) => { if (!doc) return doc; const o = doc.toObject ? doc.toObject() : { ...doc }; delete o.__v; return o; };

// ── Export ────────────────────────────────────────────────────────────────────
/** Everything the school holds about one person, as plain JSON they can keep. */
export async function buildExport(subject) {
  const user = await User.findById(subject._id ?? subject);
  if (!user) throw ApiError.notFound("Person not found");
  if (user.erasedAt) throw ApiError.conflict("This person's data has already been erased.");
  const student = await Student.findOne({ user: user._id }).populate("class", "name");
  const staff = await Staff.findOne({ user: user._id });
  const sidList = student ? [student._id] : [];
  const [documents, invoices, payments, results, attendance, reportCards, clinic, exeats, leave, loans, applications, messages, prefs, signIns, kids] = await Promise.all([
    student ? StudentDocument.find({ student: student._id }).select("title category fileName createdAt") : [],
    Invoice.find({ student: { $in: sidList } }).lean(),
    Payment.find({ student: { $in: sidList } }).lean(),
    Result.find({ student: { $in: sidList } }).lean(),
    Attendance.find({ student: { $in: sidList } }).lean(),
    ReportCard.find({ student: { $in: sidList } }).lean(),
    ClinicVisit.find({ student: { $in: sidList } }).lean(),
    Exeat.find({ student: { $in: sidList } }).lean(),
    LeaveRequest.find({ user: user._id }).lean(),
    Loan.find({ borrower: user._id }).lean(),
    Application.find({ applicant: user._id }).lean(),
    Message.find({ sender: user._id }).select("conversation body createdAt").lean(),
    NotificationPreference.findOne({ user: user._id }).lean(),
    AuditLog.find({ actor: user._id, kind: "auth" }).sort({ createdAt: -1 }).limit(200).select("action outcome ip userAgent createdAt").lean(),
    user.role === ROLES.PARENT ? childrenOf(user._id) : [],
  ]);
  return {
    exportedAt: new Date().toISOString(),
    about: "A copy of the personal data this school holds about you. Passwords and security tokens are never included.",
    account: user.toSafeJSON(),
    studentRecord: student ? clean(student) : undefined,
    documents: documents.map(clean),
    staffRecord: staff ? clean(staff) : undefined,
    children: kids.map((k) => ({ name: k.user ? name(k.user) : "", studentId: k.studentId, relationship: k.guardians.find((g) => sid(g.parent) === sid(user))?.relationship })),
    fees: { invoices, payments },
    academics: { results, attendance, reportCards },
    clinicVisits: clinic,
    boardingExeats: exeats,
    leaveRequests: leave,
    libraryLoans: loans,
    admissionApplications: applications,
    messagesSent: messages,
    notificationSettings: prefs?.prefs ?? {},
    signInHistory: signIns,
  };
}

// ── Erasure ───────────────────────────────────────────────────────────────────
/** Reasons the erasure can't go ahead yet, in words the admin can act on. Empty means it can. */
export async function erasureBlockers(subject, actor) {
  const out = [];
  if (subject.erasedAt) return ["This person has already been erased."];
  if (sid(subject) === sid(actor)) out.push("Another administrator must approve your own erasure.");
  if ([ROLES.SUPER_ADMIN, ROLES.ADMIN].includes(subject.role)) {
    const others = await User.countDocuments({ _id: { $ne: subject._id }, isActive: true, role: { $in: PRIVACY_ADMINS } });
    if (others === 0) out.push("They are the last active administrator. Make another administrator first.");
  }
  const student = await Student.findOne({ user: subject._id });
  if (student && student.status === "active") out.push("They are an enrolled student. Withdraw them or mark them graduated first.");
  const staff = await Staff.findOne({ user: subject._id });
  if (staff && staff.status !== "inactive") out.push("They are current staff. Mark their staff record inactive first.");
  if (subject.role === ROLES.PARENT) {
    const active = await Student.countDocuments({ "guardians.parent": subject._id, status: "active" });
    if (active) out.push("They are the guardian of a child who is still enrolled.");
  }
  const owned = student ? [student._id] : (await Student.find({ "guardians.parent": subject._id }).select("_id")).map((s) => s._id);
  if (owned.length) {
    const owing = await Invoice.countDocuments({ student: { $in: owned }, status: { $in: ["unpaid", "partially_paid", "overdue"] } });
    if (owing) out.push("There are unpaid school fees. Settle or cancel the invoices first.");
  }
  if (await Loan.exists({ borrower: subject._id, returnedAt: null })) out.push("They still have a library book out.");
  return out;
}

/** Removes the person's identity while keeping the records the school must keep. Returns what was erased and what was kept. */
export async function eraseIdentity(subject) {
  const erased = [];
  const id = subject._id;
  const student = await Student.findOne({ user: id });
  await User.updateOne({ _id: id }, {
    $set: { firstName: "Former", lastName: "User", email: `erased-${id}@erased.invalid`, password: await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 4), isActive: false, isEmailVerified: false, refreshTokens: [], erasedAt: new Date() },
    $unset: { phone: 1, avatarUrl: 1, calendarFeedToken: 1, passwordResetToken: 1, passwordResetExpires: 1, emailVerificationToken: 1, emailVerificationExpires: 1, lastLoginAt: 1 },
  });
  erased.push("Name, email address, phone number and photo (replaced with 'Former User')", "Sign-in access and calendar link");

  if (student) {
    const dob = new Date(Date.UTC(new Date(student.dateOfBirth).getUTCFullYear(), 0, 1));
    await Student.updateOne({ _id: student._id }, { $set: { dateOfBirth: dob, health: {}, authorisedPickup: [] }, $unset: { nationality: 1, allergies: 1, emergencyContactName: 1, emergencyContactPhone: 1 } });
    const docs = await StudentDocument.find({ student: student._id }).select("+fileKey");
    for (const d of docs) await deleteStored(d.fileKey);
    await StudentDocument.deleteMany({ student: student._id });
    erased.push("Date of birth (only the year is kept), nationality, health details, emergency contacts and pick-up list", `${docs.length} uploaded document${docs.length === 1 ? "" : "s"}`);
  }
  await Staff.updateOne({ user: id }, { $unset: { payroll: 1 } });
  if (await Staff.exists({ user: id })) erased.push("Bank, pension and tax details");

  const msgs = await Message.updateMany({ sender: id }, { $set: { body: "[Message removed]" } });
  if (msgs.modifiedCount) erased.push(`${msgs.modifiedCount} message${msgs.modifiedCount === 1 ? "" : "s"} they sent (replaced with "[Message removed]")`);
  await Notification.deleteMany({ user: id });
  await NotificationPreference.deleteMany({ user: id });
  erased.push("Notifications and notification settings");

  const kept = [
    { what: "Fee invoices and payments", why: "Financial records must be kept for tax and audit purposes." },
    { what: "Results, report cards and attendance", why: "Academic records are the school's permanent record; they no longer show a name." },
    { what: "Clinic visits and immunisations", why: "Health and safeguarding records have a retention duty; they no longer show a name." },
    { what: "Audit trail", why: "The security record of who did what can't be altered." },
  ];
  return { erased, kept };
}

// ── Requests ──────────────────────────────────────────────────────────────────
export async function openErasureRequest(actor, subjectId, reason) {
  if (!mongoose.isValidObjectId(subjectId)) throw ApiError.notFound("Person not found");
  const subject = await User.findById(subjectId);
  if (!subject) throw ApiError.notFound("Person not found");
  await assertCanActFor(actor, subject);
  if (subject.erasedAt) throw ApiError.conflict("This person has already been erased.");
  try {
    const req = await ErasureRequest.create({ subject: subject._id, subjectName: name(subject), subjectRole: subject.role, requestedBy: actor._id, requestedByName: name(actor), reason });
    const admins = await User.find({ isActive: true, role: { $in: PRIVACY_ADMINS } }).select("_id");
    await notifySafe({ users: admins.map((a) => a._id).filter((a) => sid(a) !== sid(actor)), category: "privacy", link: "/dashboard/privacy", title: "Data erasure request", body: `${name(actor)} asked for ${sid(actor) === sid(subject) ? "their own" : `${name(subject)}'s`} data to be erased.`, dedupeKey: `erase-req:${req._id}` });
    return req;
  } catch (e) {
    throw e.code === 11000 ? ApiError.conflict("There is already an open erasure request for this person.") : e;
  }
}

export async function decideErasure(actor, id, { decision, note }) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound("Request not found");
  const req = await ErasureRequest.findById(id);
  if (!req) throw ApiError.notFound("Request not found");
  if (req.status !== "pending") throw ApiError.conflict("This request has already been dealt with.");
  const subject = await User.findById(req.subject);
  const set = { decidedBy: actor._id, decidedByName: name(actor), decidedAt: new Date(), decisionNote: note };

  if (decision === "decline") {
    if (!note?.trim()) throw ApiError.badRequest("Say why the request is declined.");
    const done = await ErasureRequest.findOneAndUpdate({ _id: id, status: "pending" }, { $set: { ...set, status: "declined" } }, { new: true });
    if (!done) throw ApiError.conflict("This request has already been dealt with.");
    await notifySafe({ users: [req.requestedBy], category: "privacy", link: "/dashboard/privacy", title: "Erasure request declined", body: note, dedupeKey: `erase-no:${id}` });
    return done;
  }

  if (!subject) throw ApiError.notFound("Person not found");
  const blockers = await erasureBlockers(subject, actor);
  if (blockers.length) throw new ApiError(409, blockers[0], { blockers });
  // Claim first so a double click can't erase twice.
  const claimed = await ErasureRequest.findOneAndUpdate({ _id: id, status: "pending" }, { $set: { ...set, status: "completed" } }, { new: true });
  if (!claimed) throw ApiError.conflict("This request has already been dealt with.");
  try {
    const outcome = await eraseIdentity(subject);
    claimed.outcome = outcome;
    await claimed.save();
    if (sid(req.requestedBy) !== sid(subject)) {
      await notifySafe({ users: [req.requestedBy], category: "privacy", link: "/dashboard/privacy", title: "Erasure completed", body: `${req.subjectName}'s personal details have been erased.`, dedupeKey: `erase-ok:${id}` });
    }
    return claimed;
  } catch (e) {
    await ErasureRequest.updateOne({ _id: id }, { $set: { status: "pending" }, $unset: { decidedBy: 1, decidedByName: 1, decidedAt: 1, decisionNote: 1 } });
    throw e;
  }
}

export async function cancelErasure(actor, id) {
  const req = await ErasureRequest.findOneAndUpdate({ _id: mongoose.isValidObjectId(id) ? id : null, requestedBy: actor._id, status: "pending" }, { $set: { status: "cancelled" } }, { new: true });
  if (!req) throw ApiError.notFound("No open request of yours found");
  return req;
}
