import ClinicStockItem from "../models/ClinicStockItem.js";
import ClinicVisit from "../models/ClinicVisit.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";
import { REGION } from "../config/region.js";

const DAY = 86_400_000;
const sid = (x) => String(x?._id ?? x);
const time = (d) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: REGION.timezone });
export const FEVER = 38;

/** Does this visit warrant telling the family right away? Routine plasters and rests don't, everything else does. */
export const needsFamilyNotice = (v) => ["sent_home", "referred", "emergency"].includes(v.outcome) || v.medications.length > 0 || (v.temperature ?? 0) >= FEVER;

/** Take medicine out of stock for a visit: all or nothing, never below zero, never expired. */
async function dispense(medications) {
  const taken = [];
  const today = schoolToday();
  try {
    for (const m of medications) {
      if (!m.stockItem || !(m.quantity > 0)) continue;
      const item = await ClinicStockItem.findById(m.stockItem);
      if (!item) throw ApiError.badRequest(`"${m.name}" isn't in the clinic stock list`);
      if (item.expiryDate && item.expiryDate < today) throw ApiError.badRequest(`${item.name} has expired and can't be given`);
      const done = await ClinicStockItem.findOneAndUpdate(
        { _id: item._id, quantity: { $gte: m.quantity } },
        { $inc: { quantity: -m.quantity }, $push: { log: { delta: -m.quantity, reason: "Given at a clinic visit", at: new Date() } } },
        { new: true }
      );
      if (!done) throw ApiError.conflict(`Only ${item.quantity} ${item.unit} of ${item.name} left, not ${m.quantity}.`);
      taken.push(m);
    }
  } catch (err) {
    for (const m of taken) await ClinicStockItem.updateOne({ _id: m.stockItem }, { $inc: { quantity: m.quantity }, $push: { log: { delta: m.quantity, reason: "Put back: the visit wasn't saved", at: new Date() } } });
    throw err;
  }
  return taken;
}

export async function notifyFamily(visit) {
  const student = await Student.findById(visit.student).populate("user", "firstName lastName");
  if (!student) return null;
  const first = student.user.firstName;
  const at = time(visit.visitedAt);
  const given = visit.medications.map((m) => `${m.name}${m.dose ? ` ${m.dose}` : ""}`).join(", ");
  const copy = {
    emergency: { title: `Urgent: please call the school about ${first}`, body: `${first} was taken ill at school (${visit.complaint}) and needs you. Please call the school office as soon as you can.`, sms: `URGENT: ${first} was taken ill at school. Please call the school now.` },
    sent_home: { title: `${first} is being sent home`, body: `${first} visited the sick bay at ${at} with ${visit.complaint.toLowerCase()} and is being sent home.${visit.treatment ? ` ${visit.treatment}` : ""}`, sms: `${first} is unwell and is being sent home from school. Please collect them.` },
    referred: { title: `${first} has been referred for medical care`, body: `${first} visited the sick bay at ${at} (${visit.complaint.toLowerCase()}) and has been referred for further medical care. The school will be in touch.`, sms: `${first} has been referred for medical care. The school will contact you.` },
  }[visit.outcome] ?? {
    title: `${first} visited the sick bay`,
    body: `${first} came to the sick bay at ${at} with ${visit.complaint.toLowerCase()}.${(visit.temperature ?? 0) >= FEVER ? ` Temperature ${visit.temperature}°C.` : ""}${given ? ` Given: ${given}.` : ""} ${visit.outcome === "returned_to_class" ? "They went back to class." : "They rested and are being looked after."}`,
    sms: `${first} visited the sick bay (${visit.complaint.toLowerCase()}).`,
  };
  const users = await guardianUserIds([student._id]);
  const r = await notifySafe({ users, category: "health", link: "/dashboard/health", dedupeKey: `clinic:${visit._id}`, ...copy });
  await ClinicVisit.updateOne({ _id: visit._id }, { $set: { parentNotifiedAt: new Date() } });
  return r;
}

export async function recordVisit(body, by) {
  const student = await Student.findById(body.studentId);
  if (!student || student.status !== "active") throw ApiError.badRequest("Only current students can be seen in the sick bay");
  const visitedAt = body.visitedAt ? new Date(body.visitedAt) : new Date();
  if (visitedAt > new Date(Date.now() + 5 * 60_000)) throw ApiError.badRequest("A visit can't be in the future");

  const meds = body.medications ?? [];
  const taken = await dispense(meds);
  let visit;
  try {
    visit = await ClinicVisit.create({ ...body, student: student._id, visitedAt, medications: meds, recordedBy: by._id });
  } catch (err) {
    for (const m of taken) await ClinicStockItem.updateOne({ _id: m.stockItem }, { $inc: { quantity: m.quantity } });
    throw err;
  }
  if (needsFamilyNotice(visit)) await notifyFamily(visit);
  return ClinicVisit.findById(visit._id);
}

/** Medicines that are low or about to expire. */
export async function stockAlerts({ now = new Date(), within = 30 } = {}) {
  const today = schoolToday(now);
  const horizon = new Date(today.getTime() + within * DAY);
  const items = await ClinicStockItem.find();
  const out = [];
  for (const i of items) {
    if (i.expiryDate && i.expiryDate <= horizon) out.push({ id: sid(i), name: i.name, kind: "expiry", date: i.expiryDate.toISOString().slice(0, 10), daysLeft: Math.round((i.expiryDate - today) / DAY) });
    if (i.reorderLevel > 0 && i.quantity <= i.reorderLevel) out.push({ id: sid(i), name: i.name, kind: "low", quantity: i.quantity, unit: i.unit, reorderLevel: i.reorderLevel });
  }
  return out;
}

/** Daily: tell the nurse and administrators when medicine is running low (weekly) or nearing expiry (30, 7, 0 days). */
export async function runClinicReminders({ now = new Date() } = {}) {
  const team = await User.find({ role: { $in: [ROLES.NURSE, ROLES.ADMIN, ROLES.SUPER_ADMIN] }, isActive: true }).distinct("_id");
  if (!team.length) return { reminders: 0 };
  const week = Math.floor(schoolToday(now).getTime() / (7 * DAY));
  let sent = 0;
  for (const a of await stockAlerts({ now })) {
    let r = null;
    if (a.kind === "low") r = { key: `clinic-low:${a.id}:${week}`, title: `Low stock: ${a.name}`, body: `Only ${a.quantity} ${a.unit} of ${a.name} left (reorder level ${a.reorderLevel}).` };
    else if ([30, 7, 0].includes(a.daysLeft) || (a.daysLeft < 0 && a.daysLeft % 7 === 0)) {
      const when = a.daysLeft > 0 ? `expires in ${a.daysLeft} days` : a.daysLeft === 0 ? "expires today" : `expired ${-a.daysLeft} days ago`;
      r = { key: `clinic-exp:${a.id}:${a.date}:${a.daysLeft}`, title: `${a.name} ${when}`, body: `${a.name} ${when} (${a.date}). Expired medicine must not be given.` };
    }
    if (r) sent += (await notifySafe({ users: team, category: "health", link: "/dashboard/clinic?tab=stock", title: r.title, body: r.body, dedupeKey: r.key })).notified;
  }
  return { reminders: sent };
}
