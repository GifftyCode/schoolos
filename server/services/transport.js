import Student from "../models/Student.js";
import TransportAssignment from "../models/TransportAssignment.js";
import TransportRoute from "../models/TransportRoute.js";
import TransportStaff from "../models/TransportStaff.js";
import TransportTrip from "../models/TransportTrip.js";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";
import { REGION } from "../config/region.js";

const DAY = 86_400_000;
const sid = (x) => String(x?._id ?? x);
const time = (d) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: REGION.timezone });
const iso = (d) => new Date(d).toISOString().slice(0, 10);

const nameOf = async (studentId) => {
  const s = await Student.findById(studentId).populate("user", "firstName lastName");
  return { first: s?.user?.firstName ?? "Your child", full: s ? `${s.user.firstName} ${s.user.lastName}` : "Your child" };
};
const tellFamily = async (studentId, args) => notifySafe({ users: await guardianUserIds([studentId]), category: "transport", link: "/dashboard/transport", ...args });

// ── Seats ─────────────────────────────────────────────────────────────────────

export async function assignStudent({ studentId, routeId, stopId, direction = "both" }, by) {
  const [student, route] = await Promise.all([Student.findById(studentId).populate("user", "firstName lastName"), TransportRoute.findById(routeId).populate("vehicle")]);
  if (!student || student.status !== "active") throw ApiError.badRequest("Only current students can be given a seat");
  if (!route || !route.active) throw ApiError.notFound("That route isn't running");
  const stop = route.stops.id(stopId);
  if (!stop) throw ApiError.badRequest("Choose one of this route's stops");
  if (route.vehicle?.status === "retired") throw ApiError.badRequest("This route's vehicle has been retired. Give the route another vehicle first.");

  const existing = await TransportAssignment.findOne({ student: student._id, status: "active" }).populate("route", "name");
  if (existing) throw ApiError.conflict(`${student.user.firstName} already has a seat on the ${existing.route.name} route. End that first.`);

  if (route.vehicle) {
    const taken = await TransportAssignment.countDocuments({ route: route._id, status: "active" });
    if (taken >= route.vehicle.capacity) throw ApiError.conflict(`The ${route.name} bus is full (${route.vehicle.capacity} seats).`);
  }
  let a;
  try {
    a = await TransportAssignment.create({ student: student._id, route: route._id, stop: stop._id, direction, createdBy: by._id });
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict(`${student.user.firstName} already has a seat on a bus route.`);
    throw err;
  }
  await tellFamily(student._id, {
    title: `${student.user.firstName} has a seat on the school bus`,
    body: `${student.user.firstName} is on the ${route.name} route, picked up at ${stop.name}${stop.pickupTime ? ` around ${stop.pickupTime}` : ""}.`,
    dedupeKey: `transport:seat:${a._id}`,
  });
  return a;
}

export async function endAssignment(assignment) {
  const done = await TransportAssignment.findOneAndUpdate({ _id: assignment._id, status: "active" }, { $set: { status: "ended", endedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This seat has already been ended");
  return done;
}

// ── Trips ─────────────────────────────────────────────────────────────────────

/** Begin (or resume) a morning or afternoon run. The list of children is fixed at the moment it starts. */
export async function startTrip({ routeId, direction, date }, by) {
  const route = await TransportRoute.findById(routeId);
  if (!route || !route.active) throw ApiError.notFound("That route isn't running");
  const day = date ? new Date(`${date}T00:00:00Z`) : schoolToday();
  if (day > schoolToday()) throw ApiError.badRequest("A trip can't be started for a future day");

  const existing = await TransportTrip.findOne({ route: route._id, date: day, direction });
  if (existing) return { trip: existing, resumed: true };

  const assignments = await TransportAssignment.find({ route: route._id, status: "active", direction: { $in: ["both", direction] } });
  const order = new Map(route.stops.map((s, i) => [sid(s), i]));
  const entries = assignments
    .map((a) => ({ student: a.student, stopName: route.stops.id(a.stop)?.name ?? "", stopOrder: order.get(sid(a.stop)) ?? 999 }))
    .sort((x, y) => (direction === "morning" ? x.stopOrder - y.stopOrder : y.stopOrder - x.stopOrder)); // afternoon visits stops in reverse
  try {
    return { trip: await TransportTrip.create({ route: route._id, date: day, direction, entries, startedBy: by._id }), resumed: false };
  } catch (err) {
    if (err.code === 11000) return { trip: await TransportTrip.findOne({ route: route._id, date: day, direction }), resumed: true }; // someone started it a moment ago
    throw err;
  }
}

const ALLOWED = {
  morning: { pending: ["boarded", "absent"], boarded: ["absent"], absent: ["boarded"], dropped: [] },
  afternoon: { pending: ["boarded", "absent"], boarded: ["dropped", "absent"], absent: ["boarded"], dropped: [] },
};

/** Record a child boarding, missing the bus, or (afternoon) getting off, and tell their family. */
export async function markEntry(trip, studentId, status, by) {
  void by;
  if (trip.status !== "in_progress") throw ApiError.conflict("This trip has finished");
  const entry = trip.entries.find((e) => sid(e.student) === sid(studentId));
  if (!entry) throw ApiError.notFound("That child isn't on this trip");
  if (entry.status === status) return { trip, entry, unchanged: true };
  if (!ALLOWED[trip.direction][entry.status].includes(status)) {
    throw ApiError.conflict(entry.status === "dropped" ? "This child has already been dropped off" : `A child who is ${entry.status} can't be marked ${status}`);
  }
  const updated = await TransportTrip.findOneAndUpdate(
    { _id: trip._id, status: "in_progress", entries: { $elemMatch: { student: entry.student, status: entry.status } } },
    { $set: { "entries.$.status": status, "entries.$.at": new Date() } },
    { new: true }
  );
  if (!updated) throw ApiError.conflict("That has just been recorded by someone else. Refresh and check.");
  const { first } = await nameOf(entry.student);
  const when = time(new Date());
  const key = `transport:${trip._id}:${sid(entry.student)}:${status}`;
  if (status === "boarded") {
    await tellFamily(entry.student, trip.direction === "morning"
      ? { title: `${first} is on the bus`, body: `${first} boarded the bus at ${entry.stopName} at ${when}.`, dedupeKey: key, sms: `${first} boarded the school bus at ${entry.stopName} at ${when}.` }
      : { title: `${first} is on the bus home`, body: `${first} left school on the bus at ${when}.`, dedupeKey: key, sms: `${first} is on the school bus home (left at ${when}).` });
  } else if (status === "absent" && trip.direction === "morning") {
    await tellFamily(entry.student, { title: `${first} wasn't at the bus stop`, body: `The bus didn't pick up ${first} at ${entry.stopName} this morning. If you weren't expecting this, please contact the school.`, dedupeKey: key, sms: `${first} was not at the ${entry.stopName} bus stop this morning. Please contact the school if unexpected.` });
  } else if (status === "dropped") {
    await tellFamily(entry.student, { title: `${first} was dropped off`, body: `${first} got off the bus at ${entry.stopName} at ${when}.`, dedupeKey: key, sms: `${first} was dropped at ${entry.stopName} at ${when}.` });
  }
  return { trip: updated, entry: updated.entries.find((e) => sid(e.student) === sid(studentId)) };
}

/** Finish a trip. An afternoon trip can't end while children are still on the bus, unless the manager says so. */
export async function completeTrip(trip, { force = false } = {}) {
  if (trip.status === "completed") throw ApiError.conflict("This trip has already finished");
  const onBoard = trip.entries.filter((e) => e.status === "boarded");
  if (trip.direction === "afternoon" && onBoard.length && !force) {
    throw ApiError.conflict(`${onBoard.length} child${onBoard.length === 1 ? " is" : "ren are"} still marked as on the bus. Drop them off first, or finish anyway if they've been collected.`);
  }
  const done = await TransportTrip.findOneAndUpdate({ _id: trip._id, status: "in_progress" }, { $set: { status: "completed", completedAt: new Date() } }, { new: true });
  if (!done) throw ApiError.conflict("This trip has already finished");
  if (trip.direction === "morning") {
    for (const e of onBoard) {
      const { first } = await nameOf(e.student);
      await tellFamily(e.student, { title: `${first} arrived at school`, body: `The bus has arrived, and ${first} got to school safely at ${time(done.completedAt)}.`, dedupeKey: `transport:${trip._id}:${sid(e.student)}:arrived`, sms: `${first} arrived at school safely at ${time(done.completedAt)}.` });
    }
  }
  return { trip: done, stillOnBoard: onBoard.length };
}

/** A message to every family on a route, e.g. a delay. */
export async function noticeToRoute(route, message) {
  const seats = await TransportAssignment.find({ route: route._id, status: "active" }).select("student");
  const users = await guardianUserIds(seats.map((s) => s.student));
  if (!users.length) return { notified: 0 };
  const r = await notifySafe({ users, category: "transport", link: "/dashboard/transport", title: `School bus, ${route.name}`, body: message, sms: `School bus (${route.name}): ${message}` });
  return { notified: r.notified };
}

// ── Compliance ────────────────────────────────────────────────────────────────

/** Documents that have lapsed or are about to: insurance, roadworthiness, service due, driver's licence. */
export async function expiringItems({ within = 30, now = new Date() } = {}) {
  const today = schoolToday(now);
  const horizon = new Date(today.getTime() + within * DAY);
  const [vehicles, staff] = await Promise.all([
    Vehicle.find({ status: { $ne: "retired" } }),
    TransportStaff.find({ status: "active", licenceExpiry: { $ne: null } }),
  ]);
  const out = [];
  const add = (kind, id, label, what, date) => {
    if (!date || date > horizon) return;
    out.push({ kind, id: sid(id), label, what, date: iso(date), daysLeft: Math.round((date - today) / DAY) });
  };
  for (const v of vehicles) {
    const label = `${v.name ? `${v.name} ` : ""}${v.registration}`;
    add("vehicle", v._id, label, "Insurance", v.insuranceExpiry);
    add("vehicle", v._id, label, "Roadworthiness certificate", v.roadworthinessExpiry);
    add("vehicle", v._id, label, "Service", v.nextServiceDue);
  }
  for (const s of staff) add("driver", s._id, s.name, "Driving licence", s.licenceExpiry);
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Daily: warn the transport team 30, 7 and 0 days before anything lapses (and weekly once it has). */
export async function runTransportReminders({ now = new Date() } = {}) {
  const items = await expiringItems({ within: 30, now });
  const team = await User.find({ role: { $in: [ROLES.TRANSPORT_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN] }, isActive: true }).distinct("_id");
  if (!team.length) return { reminders: 0 };
  let sent = 0;
  for (const i of items) {
    const d = i.daysLeft;
    const marker = d === 30 || d === 7 || d === 0 ? String(d) : d < 0 && d % 7 === 0 ? `late${-d}` : null;
    if (!marker) continue;
    const when = d > 0 ? `expires in ${d} days` : d === 0 ? "expires today" : `expired ${-d} days ago`;
    sent += (await notifySafe({
      users: team, category: "transport", link: "/dashboard/transport?tab=compliance",
      title: `${i.what} ${when}: ${i.label}`, body: `${i.label}: ${i.what.toLowerCase()} ${when} (${i.date}). ${i.kind === "vehicle" ? "The vehicle shouldn't carry children without it." : "They shouldn't drive for the school without it."}`,
      dedupeKey: `transport-expiry:${i.id}:${i.what}:${i.date}:${marker}`,
    })).notified;
  }
  return { reminders: sent };
}
