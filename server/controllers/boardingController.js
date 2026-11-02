import mongoose from "mongoose";
import BoardingAllocation from "../models/BoardingAllocation.js";
import BoardingHouse from "../models/BoardingHouse.js";
import BoardingRoll from "../models/BoardingRoll.js";
import BoardingRoom from "../models/BoardingRoom.js";
import BoardingVisitor from "../models/BoardingVisitor.js";
import Exeat from "../models/Exeat.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { STAFF_ROLES, ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { allocateBed, assertHouseAccess, cancelExeat, completeRoll, decideExeat, endBed, isBoardingManager, markRoll, moveBed, requestExeat, signIn, signInVisitor, signOut, startRoll } from "../services/boarding.js";

const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const person = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : "");
const studentRef = (s) => (s?.user ? { id: sid(s), name: `${s.user.firstName} ${s.user.lastName}`, studentId: s.studentId, className: s.class?.name ?? s.yearGroup ?? "", gender: s.gender } : null);
const withUser = (q) => q.populate({ path: "student", select: "studentId yearGroup class user gender", populate: [{ path: "user", select: "firstName lastName" }, { path: "class", select: "name" }] });

/** The houses this person may run: everything for managers, their own for house parents, nothing for others. */
async function myHouseIds(user) {
  if (isBoardingManager(user)) return (await BoardingHouse.find().select("_id")).map((h) => h._id);
  return (await BoardingHouse.find({ houseParents: user._id }).select("_id")).map((h) => h._id);
}

// ── Houses & rooms ────────────────────────────────────────────────────────────
async function houseOut(h) {
  const [rooms, occupied, away, parents] = await Promise.all([
    BoardingRoom.find({ house: h._id }), BoardingAllocation.countDocuments({ house: h._id, status: "active" }), Exeat.countDocuments({ house: h._id, status: "out" }), User.find({ _id: { $in: h.houseParents } }).select("firstName lastName"),
  ]);
  const beds = rooms.filter((r) => r.status === "active").reduce((s, r) => s + r.beds, 0);
  return { id: sid(h), name: h.name, gender: h.gender, phone: h.phone || "", notes: h.notes || "", active: h.active, rooms: rooms.length, beds, occupied, free: Math.max(beds - occupied, 0), away,
    houseParents: parents.map((p) => ({ id: sid(p), name: person(p) })) };
}

export const listHouses = asyncHandler(async (req, res) => {
  const ids = await myHouseIds(req.user);
  const houses = await BoardingHouse.find({ _id: { $in: ids } }).sort({ name: 1 });
  res.json({ success: true, data: { houses: await Promise.all(houses.map(houseOut)), manager: isBoardingManager(req.user) } });
});

async function assertParents(ids = []) {
  if (!ids.length) return;
  const n = await User.countDocuments({ _id: { $in: ids }, isActive: true, role: { $in: STAFF_ROLES } });
  if (n !== new Set(ids).size) throw ApiError.badRequest("House parents must be current staff members.");
}

export const createHouse = asyncHandler(async (req, res) => {
  await assertParents(req.body.houseParents);
  try { res.status(201).json({ success: true, message: "House added", data: { house: await houseOut(await BoardingHouse.create(req.body)) } }); }
  catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a house with that name") : e; }
});

export const updateHouse = asyncHandler(async (req, res) => {
  await assertParents(req.body.houseParents);
  try {
    const h = await BoardingHouse.findByIdAndUpdate(oid(req.params.id, "House"), { $set: req.body }, { new: true });
    if (!h) throw ApiError.notFound("House not found");
    res.json({ success: true, message: "Saved", data: { house: await houseOut(h) } });
  } catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a house with that name") : e; }
});

export const getHouse = asyncHandler(async (req, res) => {
  const house = await assertHouseAccess(req.user, oid(req.params.id, "House"));
  const [rooms, allocs, away] = await Promise.all([
    BoardingRoom.find({ house: house._id }).sort({ name: 1 }),
    withUser(BoardingAllocation.find({ house: house._id, status: "active" })),
    Exeat.find({ house: house._id, status: "out" }).select("student returnBy"),
  ]);
  const awayBy = new Map(away.map((e) => [sid(e.student), e]));
  const roomItems = rooms.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((r) => ({
    id: sid(r), name: r.name, beds: r.beds, status: r.status,
    occupants: allocs.filter((a) => sid(a.room) === sid(r)).sort((a, b) => a.bed - b.bed).map((a) => ({ allocationId: sid(a), bed: a.bed, student: studentRef(a.student), away: awayBy.has(sid(a.student)) })),
  }));
  res.json({ success: true, data: { house: await houseOut(house), rooms: roomItems } });
});

export const addRooms = asyncHandler(async (req, res) => {
  const house = await BoardingHouse.findById(oid(req.params.id, "House"));
  if (!house) throw ApiError.notFound("House not found");
  try { await BoardingRoom.insertMany(req.body.rooms.map((r) => ({ ...r, house: house._id }))); }
  catch (e) { throw e.code === 11000 ? ApiError.conflict("One of those rooms already exists in this house") : e; }
  res.status(201).json({ success: true, message: "Rooms added", data: { house: await houseOut(house) } });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await BoardingRoom.findById(oid(req.params.id, "Room"));
  if (!room) throw ApiError.notFound("Room not found");
  if (req.body.beds !== undefined) {
    const top = await BoardingAllocation.find({ room: room._id, status: "active" }).sort({ bed: -1 }).limit(1);
    if (top[0] && top[0].bed > req.body.beds) throw ApiError.conflict(`Bed ${top[0].bed} is in use, so this room can't be reduced to ${req.body.beds} beds.`);
  }
  if (req.body.status === "maintenance" && (await BoardingAllocation.exists({ room: room._id, status: "active" }))) throw ApiError.conflict("Move the students out of this room before closing it.");
  room.set(req.body);
  try { await room.save(); } catch (e) { throw e.code === 11000 ? ApiError.conflict("This house already has a room with that name") : e; }
  res.json({ success: true, message: "Saved", data: { room } });
});

export const removeRoom = asyncHandler(async (req, res) => {
  const room = await BoardingRoom.findById(oid(req.params.id, "Room"));
  if (!room) throw ApiError.notFound("Room not found");
  if (await BoardingAllocation.exists({ room: room._id })) throw ApiError.conflict("This room has been used, so it stays in the records. Close it for maintenance instead.");
  await room.deleteOne();
  res.json({ success: true, message: "Room removed" });
});

// ── Beds ──────────────────────────────────────────────────────────────────────
export const findStudents = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { students: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const taken = await BoardingAllocation.find({ status: "active" }).distinct("student");
  const all = await Student.find({ status: "active", _id: { $nin: taken } }).populate("user", "firstName lastName").populate("class", "name");
  res.json({ success: true, data: { students: all.filter((s) => s.user && (re.test(`${s.user.firstName} ${s.user.lastName}`) || re.test(s.studentId))).slice(0, 12).map((s) => ({ ...studentRef(s), boardingStatus: s.boardingStatus })) } });
});

export const allocate = asyncHandler(async (req, res) => {
  const a = await allocateBed(req.body, req.user);
  res.status(201).json({ success: true, message: `Bed ${a.bed} allocated`, data: { allocation: { id: sid(a), bed: a.bed, room: sid(a.room) } } });
});
export const move = asyncHandler(async (req, res) => {
  const a = await BoardingAllocation.findById(oid(req.params.id, "Allocation"));
  if (!a || a.status !== "active") throw ApiError.notFound("That bed isn't in use");
  const n = await moveBed(a, req.body, req.user);
  res.json({ success: true, message: `Moved to bed ${n.bed}`, data: { allocation: { id: sid(n), bed: n.bed, room: sid(n.room) } } });
});
export const endAllocation = asyncHandler(async (req, res) => {
  const a = await BoardingAllocation.findById(oid(req.params.id, "Allocation"));
  if (!a) throw ApiError.notFound("Bed not found");
  await endBed(a, req.body);
  res.json({ success: true, message: "Bed given up" });
});

// ── Exeats ────────────────────────────────────────────────────────────────────
const exeatOut = (e) => ({
  id: sid(e), student: studentRef(e.student), house: e.house?.name ? { id: sid(e.house), name: e.house.name } : { id: sid(e.house), name: "" }, type: e.type, reason: e.reason || "", destination: e.destination || "",
  leaveAt: e.leaveAt, returnBy: e.returnBy, status: e.status, overdue: e.status === "out" && e.returnBy < new Date(), requestedBy: person(e.requestedBy), decidedBy: person(e.decidedBy) || null, decisionNote: e.decisionNote || "",
  collectedBy: e.collectedBy?.name ? { name: e.collectedBy.name, relationship: e.collectedBy.relationship || "", onList: e.collectedBy.onList } : null, outAt: e.outAt || null, returnedAt: e.returnedAt || null, createdAt: e.createdAt,
});
const populateExeat = (q) => withUser(q).populate("house", "name").populate("requestedBy", "firstName lastName").populate("decidedBy", "firstName lastName");

export const listExeats = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === ROLES.PARENT) {
    const kids = await Student.find({ "guardians.parent": req.user._id }).select("_id");
    filter.student = { $in: kids.map((k) => k._id) };
  } else {
    const ids = await myHouseIds(req.user);
    filter.house = req.query.house ? (ids.map(sid).includes(String(req.query.house)) ? req.query.house : null) : { $in: ids };
    if (filter.house === null) throw ApiError.forbidden("You aren't a house parent of this house.");
  }
  if (req.query.status === "overdue") Object.assign(filter, { status: "out", returnBy: { $lt: new Date() } });
  else if (["pending", "approved", "rejected", "cancelled", "out", "returned"].includes(req.query.status)) filter.status = req.query.status;
  const rows = await populateExeat(Exeat.find(filter).sort(req.query.status === "pending" ? { leaveAt: 1 } : { leaveAt: -1 }).limit(100));
  res.json({ success: true, data: { exeats: rows.map(exeatOut) } });
});

const loadExeat = async (id) => { const e = mongoose.isValidObjectId(id) ? await Exeat.findById(id) : null; if (!e) throw ApiError.notFound("Exeat not found"); return e; };
const sendExeat = async (res, ex, message, status = 200) => res.status(status).json({ success: true, message, data: { exeat: exeatOut(await populateExeat(Exeat.findById(ex._id))) } });

export const createExeat = asyncHandler(async (req, res) => sendExeat(res, await requestExeat(req.user, req.body), "Exeat requested", 201));
export const decide = asyncHandler(async (req, res) => { const e = await decideExeat(await loadExeat(req.params.id), req.user, req.body); await sendExeat(res, e, e.status === "approved" ? "Exeat approved" : "Exeat declined"); });
export const out = asyncHandler(async (req, res) => sendExeat(res, await signOut(await loadExeat(req.params.id), req.user, req.body), "Signed out"));
export const back = asyncHandler(async (req, res) => { const r = await signIn(await loadExeat(req.params.id), req.user); await sendExeat(res, r.exeat, r.late ? "Signed back in (late)" : "Signed back in"); });
export const cancel = asyncHandler(async (req, res) => sendExeat(res, await cancelExeat(await loadExeat(req.params.id), req.user), "Exeat cancelled"));

// ── Roll calls ────────────────────────────────────────────────────────────────
const rollOut = async (roll) => {
  const kids = await Student.find({ _id: { $in: roll.entries.map((e) => e.student) } }).populate("user", "firstName lastName");
  const by = new Map(kids.map((k) => [sid(k), k]));
  const allocs = await BoardingAllocation.find({ house: roll.house, student: { $in: roll.entries.map((e) => e.student) }, status: "active" }).populate("room", "name");
  const bedBy = new Map(allocs.map((a) => [sid(a.student), `${a.room.name}, bed ${a.bed}`]));
  return { id: sid(roll), house: sid(roll.house), date: roll.date.toISOString().slice(0, 10), session: roll.session, status: roll.status, completedAt: roll.completedAt || null,
    entries: roll.entries.map((e) => ({ studentId: sid(e.student), name: by.get(sid(e.student)) ? `${by.get(sid(e.student)).user.firstName} ${by.get(sid(e.student)).user.lastName}` : "Student", bed: bedBy.get(sid(e.student)) ?? "", status: e.status, at: e.at || null })) };
};
const loadRoll = async (id) => { const r = mongoose.isValidObjectId(id) ? await BoardingRoll.findById(id) : null; if (!r) throw ApiError.notFound("Roll call not found"); return r; };

export const beginRoll = asyncHandler(async (req, res) => {
  const { roll, resumed } = await startRoll({ houseId: oid(req.params.id, "House"), ...req.body }, req.user);
  res.status(resumed ? 200 : 201).json({ success: true, message: resumed ? "Roll call resumed" : "Roll call started", data: { roll: await rollOut(roll), resumed } });
});
export const getRoll = asyncHandler(async (req, res) => {
  const roll = await loadRoll(req.params.id);
  await assertHouseAccess(req.user, roll.house);
  res.json({ success: true, data: { roll: await rollOut(roll) } });
});
export const mark = asyncHandler(async (req, res) => { const { roll } = await markRoll(await loadRoll(req.params.id), req.user, req.body.studentId, req.body.status); res.json({ success: true, message: "Recorded", data: { roll: await rollOut(roll) } }); });
export const finishRoll = asyncHandler(async (req, res) => { const { roll, unchecked } = await completeRoll(await loadRoll(req.params.id), req.user, req.body); res.json({ success: true, message: "Roll call finished", data: { roll: await rollOut(roll), unchecked } }); });
export const houseRolls = asyncHandler(async (req, res) => {
  await assertHouseAccess(req.user, oid(req.params.id, "House"));
  const rolls = await BoardingRoll.find({ house: req.params.id }).sort({ date: -1, createdAt: -1 }).limit(15);
  res.json({ success: true, data: { rolls: rolls.map((r) => ({ id: sid(r), date: r.date.toISOString().slice(0, 10), session: r.session, status: r.status, total: r.entries.length, present: r.entries.filter((e) => e.status === "present").length, absent: r.entries.filter((e) => e.status === "absent").length, exeat: r.entries.filter((e) => e.status === "exeat").length, pending: r.entries.filter((e) => e.status === "pending").length })) } });
});

// ── Visitors ──────────────────────────────────────────────────────────────────
const visitorOut = (v) => ({ id: sid(v), student: studentRef(v.student), visitorName: v.visitorName, relationship: v.relationship || "", phone: v.phone || "", onList: v.onList, notes: v.notes || "", arrivedAt: v.arrivedAt, leftAt: v.leftAt || null });
export const listVisitors = asyncHandler(async (req, res) => {
  await assertHouseAccess(req.user, oid(req.params.id, "House"));
  const rows = await withUser(BoardingVisitor.find({ house: req.params.id }).sort({ arrivedAt: -1 }).limit(60));
  res.json({ success: true, data: { visitors: rows.map(visitorOut) } });
});
export const addVisitor = asyncHandler(async (req, res) => {
  const v = await signInVisitor(oid(req.params.id, "House"), req.user, req.body);
  res.status(201).json({ success: true, message: "Visitor signed in", data: { visitor: visitorOut(await withUser(BoardingVisitor.findById(v._id))) } });
});
export const visitorLeaves = asyncHandler(async (req, res) => {
  const v = await BoardingVisitor.findById(oid(req.params.id, "Visit"));
  if (!v) throw ApiError.notFound("Visit not found");
  await assertHouseAccess(req.user, v.house);
  const done = await BoardingVisitor.findOneAndUpdate({ _id: v._id, leftAt: null }, { $set: { leftAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This visitor has already signed out");
  res.json({ success: true, message: "Visitor signed out" });
});

// ── Overview & families ───────────────────────────────────────────────────────
export const overview = asyncHandler(async (req, res) => {
  const ids = await myHouseIds(req.user);
  const houses = await BoardingHouse.find({ _id: { $in: ids }, active: true }).sort({ name: 1 });
  const today = schoolToday();
  const [pending, outNow, overdue, rolls] = await Promise.all([
    Exeat.countDocuments({ house: { $in: ids }, status: "pending" }), Exeat.countDocuments({ house: { $in: ids }, status: "out" }), Exeat.countDocuments({ house: { $in: ids }, status: "out", returnBy: { $lt: new Date() } }),
    BoardingRoll.find({ house: { $in: ids }, date: today }).select("house session status"),
  ]);
  const items = await Promise.all(houses.map(houseOut));
  res.json({ success: true, data: { houses: items.map((h) => ({ ...h, rollsToday: rolls.filter((r) => sid(r.house) === h.id).map((r) => ({ session: r.session, status: r.status })) })), pendingExeats: pending, away: outNow, overdue, manager: isBoardingManager(req.user) } });
});

// GET /api/boarding/me — a parent sees their boarders' house, room, staff to call, exeats and last roll call
export const mine = asyncHandler(async (req, res) => {
  const kids = await Student.find({ "guardians.parent": req.user._id, status: "active" }).populate("user", "firstName lastName");
  const children = await Promise.all(kids.map(async (k) => {
    const a = await BoardingAllocation.findOne({ student: k._id, status: "active" }).populate("room", "name").populate("house");
    if (!a) return { student: { id: sid(k), name: `${k.user.firstName} ${k.user.lastName}` }, boarder: false };
    const [parents, exeats, roll] = await Promise.all([
      User.find({ _id: { $in: a.house.houseParents } }).select("firstName lastName phone"),
      populateExeat(Exeat.find({ student: k._id }).sort({ leaveAt: -1 }).limit(10)),
      BoardingRoll.findOne({ house: a.house._id, "entries.student": k._id }).sort({ date: -1, createdAt: -1 }),
    ]);
    const entry = roll?.entries.find((e) => sid(e.student) === sid(k));
    return { student: { id: sid(k), name: `${k.user.firstName} ${k.user.lastName}` }, boarder: true, house: { name: a.house.name, phone: a.house.phone || "" }, room: a.room.name, bed: a.bed,
      houseParents: parents.map((p) => ({ name: person(p), phone: p.phone || "" })), exeats: exeats.map(exeatOut),
      lastRoll: roll && entry ? { date: roll.date.toISOString().slice(0, 10), session: roll.session, status: entry.status } : null };
  }));
  res.json({ success: true, data: { children } });
});
