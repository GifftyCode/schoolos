import mongoose from "mongoose";
import Visitor from "../models/Visitor.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getNextSequence } from "../models/Counter.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { tt, localeFor } from "../utils/messages.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";

/** Who runs the gate: front-desk staff, and the school's leaders. */
export const GATE_ROLES = [ROLES.GATE_OFFICER, ROLES.ADMISSIONS_OFFICER, ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const HOST_ROLES = STAFF_ROLES;
const sid = (x) => String(x?._id ?? x);
const bad = (id) => !mongoose.isValidObjectId(id);
const full = (u) => (u ? `${u.firstName} ${u.lastName}` : "");
const timeText = (d) => (lang) => new Intl.DateTimeFormat(localeFor(lang), { hour: "2-digit", minute: "2-digit", timeZone: process.env.DEFAULT_TIMEZONE || "Africa/Lagos" }).format(new Date(d));

const view = (v, { hosts = new Map(), students = new Map() } = {}) => ({
  _id: v._id, badge: v.badge || "", name: v.name, phone: v.phone || "", organisation: v.organisation || "", purpose: v.purpose, status: v.status,
  host: v.host ? { id: sid(v.host), name: full(hosts.get(sid(v.host))) } : null,
  student: v.student ? { id: sid(v.student), name: students.get(sid(v.student)) ?? "" } : null,
  collectorVerified: v.collectorVerified, collectorRelationship: v.collectorRelationship || "", vehiclePlate: v.vehiclePlate || "", idType: v.idType, idLast4: v.idLast4 || "", notes: v.notes || "",
  expectedAt: v.expectedAt, checkedInAt: v.checkedInAt, checkedOutAt: v.checkedOutAt, deniedReason: v.deniedReason || "",
  /** Still signed in from an earlier day: they probably left without signing out. */
  stale: v.status === "on_site" && v.checkedInAt && v.checkedInAt < schoolToday(),
});

async function withNames(rows) {
  const hostIds = rows.map((r) => r.host).filter(Boolean);
  const studentIds = rows.map((r) => r.student).filter(Boolean);
  const [hosts, studs] = await Promise.all([User.find({ _id: { $in: hostIds } }).select("firstName lastName"), Student.find({ _id: { $in: studentIds } }).populate("user", "firstName lastName")]);
  return { hosts: new Map(hosts.map((h) => [sid(h), h])), students: new Map(studs.map((s) => [sid(s), full(s.user)])) };
}
export async function present(rows) { const n = await withNames(rows); return rows.map((r) => view(r, n)); }

/** Everyone who may collect this student: their guardians, and the other people the family has named. */
export async function authorisedCollectors(studentId) {
  if (bad(studentId)) throw ApiError.notFound("Student not found");
  const s = await Student.findOne({ _id: studentId, status: "active" }).populate("user", "firstName lastName").populate("class", "name").populate("guardians.parent", "firstName lastName phone");
  if (!s) throw ApiError.notFound("Student not found");
  const people = [
    ...s.guardians.map((g) => ({ key: `g:${sid(g.parent)}`, name: full(g.parent), relationship: g.relationship || "Guardian", phone: g.parent?.phone || "", source: "guardian" })),
    ...(s.authorisedPickup ?? []).map((p, i) => ({ key: `p:${i}`, name: p.name, relationship: p.relationship || "Authorised collector", phone: p.phone || "", source: "named" })),
  ];
  return { student: { id: sid(s), name: full(s.user), className: s.class?.name ?? "" }, people };
}

const badgeNumber = async () => `V-${String(await getNextSequence("visitor")).padStart(4, "0")}`;

/** A member of staff tells the gate to expect someone. */
export async function expectVisitor(user, b) {
  const when = new Date(b.expectedAt);
  if (when < new Date(schoolToday().getTime() - 1)) throw ApiError.badRequest("Choose today or a later date and time");
  return Visitor.create({ name: b.name, phone: b.phone, organisation: b.organisation, purpose: b.purpose, host: user._id, notes: b.notes, status: "expected", expectedAt: when, preRegisteredBy: user._id });
}

/** Sign a visitor in. If they were expected, that record is used; otherwise a new one is made. */
export async function checkIn(user, b) {
  let student = null, collectorVerified = null, relationship, name = b.name, phone = b.phone;
  if (b.purpose === "collect_student") {
    if (!b.studentId) throw ApiError.badRequest("Choose the student being collected");
    const info = await authorisedCollectors(b.studentId);
    student = info.student;
    if (b.collectorKey) {
      const person = info.people.find((p) => p.key === b.collectorKey);
      if (!person) throw ApiError.badRequest("That person isn't on this student's authorised list");
      collectorVerified = true; relationship = person.relationship; name = name || person.name; phone = phone || person.phone;
    } else {
      if (!name) throw ApiError.badRequest("Enter the collector's name");
      collectorVerified = false;
      if (!b.override) throw ApiError.conflict("That person isn't on this student's authorised list. Contact a parent, or confirm to continue anyway.");
    }
  }
  if (!name) throw ApiError.badRequest("Enter the visitor's name");
  const base = {
    name, phone, organisation: b.organisation, purpose: b.purpose, host: b.hostId && !bad(b.hostId) ? b.hostId : null, student: student?.id ?? null, collectorVerified,
    collectorRelationship: relationship, vehiclePlate: b.vehiclePlate, idType: b.idType ?? "none", idLast4: b.idLast4, notes: b.notes,
    status: "on_site", checkedInAt: new Date(), checkedInBy: user._id, badge: await badgeNumber(),
  };
  let v;
  if (b.visitorId) {
    if (bad(b.visitorId)) throw ApiError.notFound("Visitor not found");
    v = await Visitor.findOneAndUpdate({ _id: b.visitorId, status: "expected" }, { $set: { ...base, host: base.host ?? undefined } }, { new: true });
    if (!v) throw ApiError.conflict("That visitor has already been signed in or cancelled");
  } else v = await Visitor.create(base);
  await announce(v, student);
  return v;
}

async function announce(v, student) {
  if (v.host) {
    await notifySafe({
      users: [v.host], category: "visitors", title: tt("Your visitor has arrived"),
      body: tt("{name} is at the gate to see you ({badge}).", { name: v.name, badge: v.badge }), link: "/dashboard/visitors", dedupeKey: `visitor-arrived:${v._id}`,
    });
  }
  if (v.purpose === "collect_student" && student) {
    const guardians = await guardianUserIds([student.id]);
    if (v.collectorVerified) {
      await notifySafe({
        users: guardians, category: "visitors", title: tt("{first} is being collected", { first: student.name.split(" ")[0] }),
        body: tt("{student} was signed out at {time} with {who}.", { student: student.name, time: timeText(v.checkedInAt), who: v.name }), link: "/dashboard/attendance", dedupeKey: `collect:${v._id}`,
      });
    } else {
      await notifySafe({
        users: guardians, category: "visitors", title: tt("Someone not on your list is collecting {first}", { first: student.name.split(" ")[0] }),
        body: tt("{who} came to collect {student} at {time} and is not on the authorised list. The school may call you to confirm. If this is a mistake, contact the school now.", { who: v.name, student: student.name, time: timeText(v.checkedInAt) }),
        link: "/dashboard/children", dedupeKey: `collect-unlisted:${v._id}`,
      });
    }
  }
}

export async function checkOut(user, id) {
  if (bad(id)) throw ApiError.notFound("Visitor not found");
  const v = await Visitor.findOneAndUpdate({ _id: id, status: "on_site" }, { $set: { status: "left", checkedOutAt: new Date(), checkedOutBy: user._id } }, { new: true });
  if (!v) throw ApiError.conflict("That visitor isn't signed in");
  return v;
}

export async function deny(user, id, reason) {
  if (bad(id)) throw ApiError.notFound("Visitor not found");
  const v = await Visitor.findOneAndUpdate({ _id: id, status: "expected" }, { $set: { status: "denied", deniedReason: reason } }, { new: true });
  if (!v) throw ApiError.conflict("Only an expected visitor can be turned away here");
  return v;
}

/** The host (or the gate) cancels an expected visit. */
export async function cancelExpected(user, id) {
  if (bad(id)) throw ApiError.notFound("Visitor not found");
  const v = await Visitor.findById(id);
  if (!v || v.status !== "expected") throw ApiError.conflict("That visit can't be cancelled");
  if (sid(v.host) !== sid(user) && !GATE_ROLES.includes(user.role)) throw ApiError.forbidden();
  v.status = "cancelled";
  await v.save();
  return v;
}

/** Remove personal details from visits older than a number of months. The record (date, purpose) stays for statistics. */
export async function purgeOld(months, now = new Date()) {
  const cutoff = new Date(now); cutoff.setMonth(cutoff.getMonth() - months);
  const res = await Visitor.updateMany(
    { anonymised: false, status: { $ne: "on_site" }, $or: [{ checkedInAt: { $lt: cutoff } }, { checkedInAt: null, expectedAt: { $lt: cutoff } }] },
    { $set: { name: "Visitor", anonymised: true }, $unset: { phone: "", organisation: "", vehiclePlate: "", idLast4: "", notes: "", collectorRelationship: "" }, $setOnInsert: {} }
  );
  return res.modifiedCount;
}
