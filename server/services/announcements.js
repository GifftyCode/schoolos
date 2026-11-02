import mongoose from "mongoose";import Announcement from "../models/Announcement.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { ROLES, ALL_ROLES } from "../utils/roles.js";
import { audienceFilter, isLeader } from "./calendarService.js";
import { notify } from "./notifications.js";
import { unique } from "./recipients.js";

const BATCH = 500;
export const LINK = "/dashboard/announcements";
export const dedupeKeyFor = (announcement) => `announcement:${announcement._id}`;

/**
 * Who an announcement reaches, as user ids. Mirrors what the feed shows each person:
 * role must match (empty = everyone) and, if classes are chosen, the person must belong to
 * one of them: students in the class, their guardians, or its teachers. Leaders are included
 * only when their role is named explicitly, so "Year 7 parents" doesn't message the whole
 * leadership team.
 */
export async function resolveAudience({ audienceRoles = [], classes = [] }) {
  const roles = audienceRoles.length ? audienceRoles : ALL_ROLES;
  const active = { isActive: true, role: { $in: roles } };

  if (classes.length === 0) {
    return (await User.find(active).distinct("_id")).map(String);
  }

  const [students, classDocs] = await Promise.all([
    Student.find({ class: { $in: classes }, status: "active" }).select("user guardians.parent"),
    Class.find({ _id: { $in: classes } }).select("classTeacher subjects.teacher"),
  ]);
  const staffIds = unique(classDocs.flatMap((c) => [c.classTeacher, ...c.subjects.map((s) => s.teacher)]));
  const staff = await Staff.find({ _id: { $in: staffIds } }).select("user");

  const candidates = unique([
    ...students.map((s) => s.user),
    ...students.flatMap((s) => s.guardians.map((g) => g.parent)),
    ...staff.map((s) => s.user),
  ]);
  const people = await User.find({ ...active, _id: { $in: candidates } }).distinct("_id");

  const leaderRoles = roles.filter((r) => audienceRoles.includes(r) && [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(r));
  const leaders = leaderRoles.length ? await User.find({ isActive: true, role: { $in: leaderRoles } }).distinct("_id") : [];
  return unique([...people, ...leaders]);
}

/** Headcount by role, for the "who will this reach" preview. */
export async function previewAudience(audience) {
  const ids = await resolveAudience(audience);
  const rows = await User.aggregate([{ $match: { _id: { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) } } }, { $group: { _id: "$role", count: { $sum: 1 } } }]);
  return { total: ids.length, byRole: Object.fromEntries(rows.map((r) => [r._id, r.count]).sort((a, b) => b[1] - a[1])) };
}

/** Mongo filter for what this user may see in the feed. Leaders see everything, drafts included. */
export async function feedFilter(user, { status } = {}) {
  if (isLeader(user)) return status ? { status } : {};
  const audience = await audienceFilter(user);
  const live = { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] };
  return { $and: [{ status: "published" }, live, audience] };
}

const snippet = (text, n = 240) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/**
 * Publish a draft: flip it to published exactly once (so a double click or a retry can't
 * announce twice), then tell everyone in the audience through their own preferences.
 * @returns the updated announcement, or null if it wasn't a draft.
 */
export async function publishAnnouncement(id, publisher) {
  const claimed = await Announcement.findOneAndUpdate(
    { _id: id, status: "draft" },
    { $set: { status: "published", publishedAt: new Date(), sortAt: new Date(), publishedBy: publisher._id } },
    { new: true }
  );
  if (!claimed) return null;

  const audience = await resolveAudience(claimed);
  const urgent = claimed.priority === "urgent";
  const totals = { audience: audience.length, inApp: 0, emails: 0, sms: 0 };
  for (let i = 0; i < audience.length; i += BATCH) {
    const r = await notify({
      users: audience.slice(i, i + BATCH),
      category: "announcements",
      title: urgent ? `Urgent: ${claimed.title}` : claimed.title,
      body: snippet(claimed.body),
      link: LINK,
      dedupeKey: dedupeKeyFor(claimed),
      sms: urgent ? `URGENT: ${claimed.title}. ${snippet(claimed.body, 120)}` : `${claimed.title}. ${snippet(claimed.body, 120)}`,
    });
    totals.inApp += r.notified;
    totals.emails += r.emails;
    totals.sms += r.sms;
  }
  claimed.delivery = totals;
  await claimed.save();
  return claimed;
}

/** How many of those told have opened it. */
export const readCount = (announcement) =>
  Notification.countDocuments({ dedupeKey: dedupeKeyFor(announcement), inApp: true, readAt: { $ne: null } });
