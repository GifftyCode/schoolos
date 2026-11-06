import BoardingAllocation from "../models/BoardingAllocation.js";
import BoardingHouse from "../models/BoardingHouse.js";
import BoardingRoll from "../models/BoardingRoll.js";
import BoardingRoom from "../models/BoardingRoom.js";
import BoardingVisitor from "../models/BoardingVisitor.js";
import Exeat from "../models/Exeat.js";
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
const clock = (d) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: REGION.timezone });
const when = (d) => new Intl.DateTimeFormat(REGION.locale, { timeZone: REGION.timezone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(d));

// ── Who may do what ───────────────────────────────────────────────────────────

/** Whole-school boarding authority: set up houses, allocate beds, see every house. */
export const BOARDING_MANAGERS = [ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
export const isBoardingManager = (u) => BOARDING_MANAGERS.includes(u.role);

/** Running a house day to day: the managers, or a house parent of that very house. */
export async function assertHouseAccess(user, houseId) {
  const house = await BoardingHouse.findById(houseId);
  if (!house) throw ApiError.notFound("House not found");
  if (!isBoardingManager(user) && !house.houseParents.some((p) => sid(p) === sid(user))) throw ApiError.forbidden("You aren't a house parent of this house.");
  return house;
}

async function houseTeam(house, exclude) {
  const ids = house.houseParents.map(sid).filter((i) => i !== sid(exclude));
  if (ids.length) return ids;
  return User.find({ role: { $in: BOARDING_MANAGERS }, isActive: true, _id: { $ne: exclude } }).distinct("_id");
}

const firstName = async (studentId) => (await Student.findById(studentId).populate("user", "firstName"))?.user?.firstName ?? "Your child";
const tellFamily = async (studentId, args) => notifySafe({ users: await guardianUserIds([studentId]), category: "boarding", link: "/dashboard/boarding", ...args });

/** The names a boarder may leave or be visited with: their guardians and the authorised pick-up list. */
async function knownPeople(studentId) {
  const s = await Student.findById(studentId).populate("guardians.parent", "firstName lastName");
  return [...s.guardians.map((g) => `${g.parent.firstName} ${g.parent.lastName}`), ...(s.authorisedPickup ?? []).map((p) => p.name)].map((n) => n.trim().toLowerCase());
}
const isKnown = async (studentId, name) => (await knownPeople(studentId)).includes(String(name).trim().toLowerCase());

// ── Beds ──────────────────────────────────────────────────────────────────────

export async function allocateBed({ studentId, roomId, bed, note }, by) {
  const [student, room] = await Promise.all([Student.findById(studentId).populate("user", "firstName lastName"), BoardingRoom.findById(roomId)]);
  if (!student || student.status !== "active") throw ApiError.badRequest("Only current students can be given a bed");
  if (!room) throw ApiError.notFound("Room not found");
  if (room.status !== "active") throw ApiError.badRequest("That room is closed for maintenance");
  const house = await BoardingHouse.findById(room.house);
  if (!house.active) throw ApiError.badRequest("That house isn't in use");
  if ((house.gender === "boys" && student.gender !== "male") || (house.gender === "girls" && student.gender !== "female")) {
    throw ApiError.badRequest(`${house.name} is a ${house.gender}' house, so ${student.user.firstName} can't be placed there.`);
  }
  const existing = await BoardingAllocation.findOne({ student: student._id, status: "active" }).populate("room", "name").populate("house", "name");
  if (existing) throw ApiError.conflict(`${student.user.firstName} already has a bed in ${existing.house.name}, ${existing.room.name}. Move them instead.`);

  const taken = new Set((await BoardingAllocation.find({ room: room._id, status: "active" })).map((a) => a.bed));
  let chosen = bed;
  if (chosen) {
    if (chosen > room.beds) throw ApiError.badRequest(`${room.name} only has ${room.beds} beds.`);
    if (taken.has(chosen)) throw ApiError.conflict(`Bed ${chosen} in ${room.name} is taken.`);
  } else {
    chosen = Array.from({ length: room.beds }, (_, i) => i + 1).find((n) => !taken.has(n));
    if (!chosen) throw ApiError.conflict(`${room.name} is full.`);
  }
  try {
    const a = await BoardingAllocation.create({ student: student._id, house: house._id, room: room._id, bed: chosen, note, createdBy: by._id });
    await Student.updateOne({ _id: student._id }, { $set: { boardingStatus: "boarding" } });
    return a;
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict("That bed has just been taken. Pick another.");
    throw err;
  }
}

export async function endBed(allocation, { becomesDay = true } = {}) {
  const done = await BoardingAllocation.findOneAndUpdate({ _id: allocation._id, status: "active" }, { $set: { status: "ended", endedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This bed has already been given up");
  if (becomesDay) await Student.updateOne({ _id: allocation.student }, { $set: { boardingStatus: "day" } });
  return done;
}

export async function moveBed(allocation, { roomId, bed }, by) {
  await endBed(allocation, { becomesDay: false });
  try {
    return await allocateBed({ studentId: allocation.student, roomId, bed, note: "Moved" }, by);
  } catch (err) {
    await BoardingAllocation.updateOne({ _id: allocation._id }, { $set: { status: "active" }, $unset: { endedAt: 1 } }); // the move failed: they keep their old bed
    throw err;
  }
}

// ── Exeats ────────────────────────────────────────────────────────────────────

export async function requestExeat(user, body) {
  const alloc = await BoardingAllocation.findOne({ student: body.studentId, status: "active" });
  if (!alloc) throw ApiError.badRequest("That student isn't a boarder, so doesn't need an exeat.");
  const student = await Student.findById(body.studentId);
  const isParent = user.role === ROLES.PARENT;
  if (isParent) {
    if (!student.guardians.some((g) => sid(g.parent) === sid(user))) throw ApiError.forbidden("You can only request an exeat for your own child.");
  } else {
    await assertHouseAccess(user, alloc.house);
  }
  const leaveAt = new Date(body.leaveAt);
  const returnBy = new Date(body.returnBy);
  if (leaveAt < new Date(Date.now() - 3_600_000)) throw ApiError.badRequest("The leaving time has already passed.");
  if (returnBy <= leaveAt) throw ApiError.badRequest("The return time must be after the leaving time.");
  if ((returnBy - leaveAt) / DAY > 45) throw ApiError.badRequest("An exeat can be at most 45 days. For a longer absence, speak to the school.");
  const clash = await Exeat.findOne({ student: student._id, status: { $in: ["pending", "approved", "out"] }, leaveAt: { $lt: returnBy }, returnBy: { $gt: leaveAt } });
  if (clash) throw ApiError.conflict(`There's already an exeat for ${when(clash.leaveAt)} to ${when(clash.returnBy)} that overlaps this one.`);

  const ex = await Exeat.create({ student: student._id, house: alloc.house, type: body.type, reason: body.reason, destination: body.destination, leaveAt, returnBy, requestedBy: user._id,
    ...(!isParent && body.approved ? { status: "approved", decidedBy: user._id, decidedAt: new Date(), decisionNote: "Arranged with the family" } : {}) });
  const first = await firstName(student._id);
  if (ex.status === "pending") {
    const house = await BoardingHouse.findById(alloc.house);
    await notifySafe({ users: await houseTeam(house, user._id), category: "boarding", link: "/dashboard/boarding?tab=exeats", title: `Exeat request for ${first}`, body: `${first} to ${body.destination || "home"} from ${when(leaveAt)} until ${when(returnBy)}${body.reason ? ` (${body.reason})` : ""}.`, dedupeKey: `exeat-req:${ex._id}` });
  } else {
    await tellFamily(student._id, { title: `Exeat approved for ${first}`, body: `${first} may leave on ${when(leaveAt)} and should be back by ${when(returnBy)}.`, dedupeKey: `exeat-dec:${ex._id}` });
  }
  return ex;
}

export async function decideExeat(ex, user, { decision, note }) {
  await assertHouseAccess(user, ex.house);
  const status = decision === "approve" ? "approved" : "rejected";
  const done = await Exeat.findOneAndUpdate({ _id: ex._id, status: "pending" }, { $set: { status, decidedBy: user._id, decidedAt: new Date(), decisionNote: note || undefined } }, { new: true });
  if (!done) throw ApiError.conflict(`This exeat has already been ${ex.status}`);
  const first = await firstName(ex.student);
  const users = [...new Set([sid(ex.requestedBy), ...(await guardianUserIds([ex.student]))])];
  await notifySafe({ users, category: "boarding", link: "/dashboard/boarding", dedupeKey: `exeat-dec:${ex._id}`,
    title: status === "approved" ? `Exeat approved for ${first}` : `Exeat declined for ${first}`,
    body: status === "approved" ? `${first} may leave on ${when(ex.leaveAt)} and should be back by ${when(ex.returnBy)}.${note ? ` ${note}` : ""}` : `${first}'s exeat request was declined.${note ? ` ${note}` : ""}` });
  return done;
}

export async function signOut(ex, user, { name, relationship, phone, confirmUnlisted }) {
  await assertHouseAccess(user, ex.house);
  if (ex.status !== "approved") throw ApiError.conflict(ex.status === "pending" ? "This exeat hasn't been approved yet." : `This exeat is ${ex.status}.`);
  if (new Date(ex.leaveAt) > new Date(Date.now() + 6 * 3_600_000)) throw ApiError.badRequest(`This exeat starts ${when(ex.leaveAt)}. A child can't be signed out more than a few hours early.`);
  const onList = await isKnown(ex.student, name);
  if (!onList && !confirmUnlisted) throw ApiError.conflict(`${name} isn't one of this child's guardians or on their authorised pick-up list. Check who they are, then confirm to sign the child out.`);
  const done = await Exeat.findOneAndUpdate({ _id: ex._id, status: "approved" }, { $set: { status: "out", outAt: new Date(), outBy: user._id, collectedBy: { name, relationship, phone, onList } } }, { new: true });
  if (!done) throw ApiError.conflict("This child has just been signed out by someone else");
  const first = await firstName(ex.student);
  await tellFamily(ex.student, { title: `${first} has left school`, body: `${first} left school at ${clock(done.outAt)} with ${name}${relationship ? ` (${relationship})` : ""}. Expected back by ${when(ex.returnBy)}.${onList ? "" : " This person wasn't on the authorised list; the house parent confirmed them."}`, dedupeKey: `exeat-out:${ex._id}`, sms: `${first} left school at ${clock(done.outAt)} with ${name}. Due back ${when(ex.returnBy)}.` });
  return done;
}

export async function signIn(ex, user) {
  await assertHouseAccess(user, ex.house);
  if (ex.status !== "out") throw ApiError.conflict(ex.status === "returned" ? "This child is already back." : "This child hasn't been signed out.");
  const done = await Exeat.findOneAndUpdate({ _id: ex._id, status: "out" }, { $set: { status: "returned", returnedAt: new Date(), returnedTo: user._id } }, { new: true });
  if (!done) throw ApiError.conflict("This child has just been signed back in");
  const first = await firstName(ex.student);
  const late = done.returnedAt > ex.returnBy;
  await tellFamily(ex.student, { title: `${first} is back at school`, body: `${first} was signed back in at ${clock(done.returnedAt)}${late ? " (after the agreed time)" : ""}.`, dedupeKey: `exeat-in:${ex._id}`, sms: `${first} is back at school (${clock(done.returnedAt)}).` });
  return { exeat: done, late };
}

export async function cancelExeat(ex, user) {
  const mine = sid(ex.requestedBy) === sid(user);
  if (!mine) await assertHouseAccess(user, ex.house);
  const done = await Exeat.findOneAndUpdate({ _id: ex._id, status: { $in: ["pending", "approved"] } }, { $set: { status: "cancelled", decidedBy: user._id, decidedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict(ex.status === "out" ? "The child has already left. Sign them back in instead." : `This exeat is already ${ex.status}.`);
  return done;
}

// ── Roll calls ────────────────────────────────────────────────────────────────

const SESSION_LABEL = { morning: "morning roll call", evening: "evening prep", lights_out: "lights out" };

export async function startRoll({ houseId, session, date }, user) {
  const house = await assertHouseAccess(user, houseId);
  const day = date ? new Date(`${date}T00:00:00Z`) : schoolToday();
  if (day > schoolToday()) throw ApiError.badRequest("A roll call can't be started for a future day.");
  const existing = await BoardingRoll.findOne({ house: house._id, date: day, session });
  if (existing) return { roll: existing, resumed: true };

  const beds = await BoardingAllocation.find({ house: house._id, status: "active" }).populate("room", "name");
  const away = new Set((await Exeat.find({ student: { $in: beds.map((b) => b.student) }, status: "out" }).select("student")).map((e) => sid(e.student)));
  const entries = beds.sort((a, b) => a.room.name.localeCompare(b.room.name, undefined, { numeric: true }) || a.bed - b.bed)
    .map((a) => ({ student: a.student, status: away.has(sid(a.student)) ? "exeat" : "pending", ...(away.has(sid(a.student)) ? { at: new Date() } : {}) }));
  try {
    return { roll: await BoardingRoll.create({ house: house._id, date: day, session, entries, takenBy: user._id }), resumed: false };
  } catch (err) {
    if (err.code === 11000) return { roll: await BoardingRoll.findOne({ house: house._id, date: day, session }), resumed: true };
    throw err;
  }
}

export async function markRoll(roll, user, studentId, status) {
  const house = await assertHouseAccess(user, roll.house);
  if (roll.status !== "in_progress") throw ApiError.conflict("This roll call has finished.");
  const entry = roll.entries.find((e) => sid(e.student) === sid(studentId));
  if (!entry) throw ApiError.notFound("That child isn't on this roll.");
  if (entry.status === status) return { roll, unchanged: true };
  const updated = await BoardingRoll.findOneAndUpdate({ _id: roll._id, status: "in_progress", entries: { $elemMatch: { student: entry.student, status: entry.status } } }, { $set: { "entries.$.status": status, "entries.$.at": new Date() } }, { new: true });
  if (!updated) throw ApiError.conflict("That has just been recorded by someone else. Refresh and check.");
  const first = await firstName(entry.student);
  const label = SESSION_LABEL[roll.session];
  if (status === "absent") {
    const key = `roll:${roll._id}:${sid(entry.student)}`;
    await tellFamily(entry.student, { title: `${first} wasn't in the house at ${label}`, body: `${first} wasn't accounted for at ${label} (${clock(new Date())}). The house staff are looking into it and will update you shortly.`, dedupeKey: `${key}:absent`, sms: `${first} was not found in the boarding house at ${label}. Staff are checking. We will update you.` });
    await notifySafe({ users: await houseTeam(house, user._id), category: "boarding", link: "/dashboard/boarding", title: `${first} is missing at ${label}`, body: `${house.name}: ${first} wasn't accounted for at ${label}.`, dedupeKey: `${key}:staff` });
  } else if (entry.status === "absent" && status === "present") {
    await tellFamily(entry.student, { title: `${first} has been found`, body: `${first} is accounted for and safe in the house.`, dedupeKey: `roll:${roll._id}:${sid(entry.student)}:found`, sms: `${first} has been found and is safe in the boarding house.` });
  }
  return { roll: updated };
}

export async function completeRoll(roll, user, { force = false } = {}) {
  await assertHouseAccess(user, roll.house);
  if (roll.status === "completed") throw ApiError.conflict("This roll call has already finished.");
  const waiting = roll.entries.filter((e) => e.status === "pending");
  if (waiting.length && !force) throw ApiError.conflict(`${waiting.length} student${waiting.length === 1 ? " hasn't" : "s haven't"} been checked yet. Check them, or finish anyway if you must.`);
  const done = await BoardingRoll.findOneAndUpdate({ _id: roll._id, status: "in_progress" }, { $set: { status: "completed", completedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This roll call has already finished.");
  return { roll: done, unchecked: waiting.length };
}

// ── Visitors ──────────────────────────────────────────────────────────────────

export async function signInVisitor(houseId, user, { studentId, visitorName, relationship, phone, notes, confirmUnlisted }) {
  const house = await assertHouseAccess(user, houseId);
  const alloc = await BoardingAllocation.findOne({ student: studentId, house: house._id, status: "active" });
  if (!alloc) throw ApiError.badRequest("That student isn't a boarder in this house.");
  if (await Exeat.exists({ student: studentId, status: "out" })) throw ApiError.badRequest("That student is away from school on an exeat.");
  const onList = await isKnown(studentId, visitorName);
  if (!onList && !confirmUnlisted) throw ApiError.conflict(`${visitorName} isn't one of this child's guardians or on their authorised list. Check who they are before letting them in.`);
  const v = await BoardingVisitor.create({ student: studentId, house: house._id, visitorName, relationship, phone, notes, onList, recordedBy: user._id });
  if (!onList) {
    const first = await firstName(studentId);
    await tellFamily(studentId, { title: `${first} had a visitor`, body: `${visitorName}${relationship ? ` (${relationship})` : ""} visited ${first} at ${clock(v.arrivedAt)}. They weren't on ${first}'s authorised list; the house parent checked and allowed the visit. If you don't know them, please tell the school.`, dedupeKey: `visitor:${v._id}` });
  }
  return v;
}

// ── Reminders ─────────────────────────────────────────────────────────────────

/** Daily: tell families and house staff about children who are overdue back from an exeat, and families whose child is due back soon. */
export async function runBoardingReminders({ now = new Date() } = {}) {
  const today = schoolToday(now).toISOString().slice(0, 10);
  let sent = 0;
  const out = await Exeat.find({ status: "out" });
  for (const ex of out) {
    const first = await firstName(ex.student);
    const house = await BoardingHouse.findById(ex.house);
    if (ex.returnBy < now) {
      const r = await tellFamily(ex.student, { title: `${first} is overdue back at school`, body: `${first} was due back on ${when(ex.returnBy)} and hasn't been signed back in. Please contact the house or bring them back.`, dedupeKey: `exeat-overdue:${ex._id}:${today}`, sms: `${first} was due back at school ${when(ex.returnBy)} and is not yet signed in. Please contact the house.` });
      const s = await notifySafe({ users: await houseTeam(house), category: "boarding", link: "/dashboard/boarding?tab=exeats", title: `${first} is overdue from exeat`, body: `${first} was due back ${when(ex.returnBy)}.`, dedupeKey: `exeat-overdue-staff:${ex._id}:${today}` });
      sent += r.notified + s.notified;
    } else if (ex.returnBy - now < DAY) {
      sent += (await tellFamily(ex.student, { title: `${first} is due back soon`, body: `${first} is due back at school by ${when(ex.returnBy)}.`, dedupeKey: `exeat-due:${ex._id}` })).notified;
    }
  }
  return { reminders: sent };
}
