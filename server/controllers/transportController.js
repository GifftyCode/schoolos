import mongoose from "mongoose";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import TransportAssignment from "../models/TransportAssignment.js";
import TransportRoute from "../models/TransportRoute.js";
import TransportStaff from "../models/TransportStaff.js";
import TransportTrip from "../models/TransportTrip.js";
import Vehicle from "../models/Vehicle.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { renderManifest } from "../services/pdfReports.js";
import { assignStudent, completeTrip, endAssignment, expiringItems, markEntry, noticeToRoute, startTrip } from "../services/transport.js";

const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const person = (p) => (p ? { id: sid(p), name: p.name, phone: p.phone, kind: p.kind } : null);
const vehicleOut = (v) => (v ? { id: sid(v), registration: v.registration, name: v.name || "", type: v.type, make: v.make || "", capacity: v.capacity, status: v.status, insuranceExpiry: iso(v.insuranceExpiry), roadworthinessExpiry: iso(v.roadworthinessExpiry), lastServiceDate: iso(v.lastServiceDate), nextServiceDue: iso(v.nextServiceDue), notes: v.notes || "" } : null);
const staffOut = (s) => ({ id: sid(s), name: s.name, kind: s.kind, phone: s.phone, licenceNumber: s.licenceNumber || "", licenceExpiry: iso(s.licenceExpiry), status: s.status, notes: s.notes || "" });

// ── Overview ──────────────────────────────────────────────────────────────────
export const overview = asyncHandler(async (req, res) => {
  const today = schoolToday();
  const [vehicles, routes, seats, trips, expiring] = await Promise.all([
    Vehicle.countDocuments({ status: "active" }), TransportRoute.find({ active: true }).select("name vehicle driver minder"),
    TransportAssignment.countDocuments({ status: "active" }), TransportTrip.find({ date: today }).populate("route", "name"), expiringItems({ within: 30 }),
  ]);
  res.json({ success: true, data: {
    vehicles, routes: routes.length, seats, expiring,
    needsAttention: routes.filter((r) => !r.vehicle || !r.driver).map((r) => ({ id: sid(r), name: r.name, missing: [!r.vehicle && "vehicle", !r.driver && "driver", !r.minder && "minder"].filter(Boolean) })),
    today: trips.map((t) => ({ id: sid(t), route: t.route?.name, direction: t.direction, status: t.status, boarded: t.entries.filter((e) => ["boarded", "dropped"].includes(e.status)).length, total: t.entries.length })),
  } });
});
export const compliance = asyncHandler(async (req, res) => res.json({ success: true, data: { items: await expiringItems({ within: 60 }) } }));

// ── Vehicles & staff ──────────────────────────────────────────────────────────
export const listVehicles = asyncHandler(async (req, res) => res.json({ success: true, data: { vehicles: (await Vehicle.find().sort({ registration: 1 })).map(vehicleOut) } }));
export const createVehicle = asyncHandler(async (req, res) => {
  try { res.status(201).json({ success: true, message: "Vehicle added", data: { vehicle: vehicleOut(await Vehicle.create(req.body)) } }); }
  catch (e) { throw e.code === 11000 ? ApiError.conflict("A vehicle with that plate number already exists") : e; }
});
export const updateVehicle = asyncHandler(async (req, res) => {
  const v = await Vehicle.findById(oid(req.params.id, "Vehicle"));
  if (!v) throw ApiError.notFound("Vehicle not found");
  if (req.body.capacity !== undefined) {
    const busiest = await TransportRoute.find({ vehicle: v._id }).distinct("_id");
    for (const r of busiest) if ((await TransportAssignment.countDocuments({ route: r, status: "active" })) > req.body.capacity) throw ApiError.conflict("A route using this vehicle already has more children than that. Move some first.");
  }
  v.set(req.body);
  try { await v.save(); } catch (e) { throw e.code === 11000 ? ApiError.conflict("A vehicle with that plate number already exists") : e; }
  res.json({ success: true, message: "Saved", data: { vehicle: vehicleOut(v) } });
});
export const listStaff = asyncHandler(async (req, res) => res.json({ success: true, data: { staff: (await TransportStaff.find().sort({ kind: 1, name: 1 })).map(staffOut) } }));
export const createStaff = asyncHandler(async (req, res) => res.status(201).json({ success: true, message: "Added", data: { person: staffOut(await TransportStaff.create(req.body)) } }));
export const updateStaff = asyncHandler(async (req, res) => {
  const s = await TransportStaff.findByIdAndUpdate(oid(req.params.id, "Person"), { $set: req.body }, { new: true });
  if (!s) throw ApiError.notFound("Person not found");
  res.json({ success: true, message: "Saved", data: { person: staffOut(s) } });
});

// ── Routes ────────────────────────────────────────────────────────────────────
async function assertCrew({ vehicle, driver, minder }) {
  if (vehicle && !(await Vehicle.exists({ _id: vehicle }))) throw ApiError.badRequest("That vehicle doesn't exist");
  if (driver && !(await TransportStaff.exists({ _id: driver, kind: "driver" }))) throw ApiError.badRequest("Choose a driver from the drivers list");
  if (minder && !(await TransportStaff.exists({ _id: minder, kind: "minder" }))) throw ApiError.badRequest("Choose a minder from the minders list");
}

const routeOut = async (route) => {
  const [vehicle, driver, minder, seats] = await Promise.all([
    route.vehicle ? Vehicle.findById(route.vehicle) : null, route.driver ? TransportStaff.findById(route.driver) : null, route.minder ? TransportStaff.findById(route.minder) : null,
    TransportAssignment.countDocuments({ route: route._id, status: "active" }),
  ]);
  return { id: sid(route), name: route.name, description: route.description || "", fee: route.fee, active: route.active, seats, capacity: vehicle?.capacity ?? null,
    vehicle: vehicleOut(vehicle), driver: person(driver), minder: person(minder), stops: route.stops.map((s) => ({ id: sid(s), name: s.name, pickupTime: s.pickupTime || "", dropoffTime: s.dropoffTime || "" })) };
};

export const listRoutes = asyncHandler(async (req, res) => {
  const routes = await TransportRoute.find().sort({ name: 1 });
  res.json({ success: true, data: { routes: await Promise.all(routes.map(routeOut)) } });
});

async function roster(route) {
  const seats = await TransportAssignment.find({ route: route._id, status: "active" }).populate({ path: "student", select: "studentId user class", populate: [{ path: "user", select: "firstName lastName" }, { path: "class", select: "name" }] });
  return seats.map((a) => ({ assignmentId: sid(a), stopId: sid(a.stop), direction: a.direction, student: { id: sid(a.student), name: `${a.student.user.firstName} ${a.student.user.lastName}`, studentId: a.student.studentId, className: a.student.class?.name ?? "" } }));
}

export const getRoute = asyncHandler(async (req, res) => {
  const route = await TransportRoute.findById(oid(req.params.id, "Route"));
  if (!route) throw ApiError.notFound("Route not found");
  res.json({ success: true, data: { route: await routeOut(route), roster: await roster(route) } });
});

export const createRoute = asyncHandler(async (req, res) => {
  await assertCrew(req.body);
  try {
    const route = await TransportRoute.create({ ...req.body, stops: req.body.stops.map(({ id, ...s }) => { void id; return s; }) });
    res.status(201).json({ success: true, message: "Route added", data: { route: await routeOut(route) } });
  } catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a route with that name") : e; }
});

export const updateRoute = asyncHandler(async (req, res) => {
  const route = await TransportRoute.findById(oid(req.params.id, "Route"));
  if (!route) throw ApiError.notFound("Route not found");
  await assertCrew(req.body);
  const { stops, ...rest } = req.body;
  if (stops) {
    if (stops.some((s) => s.id && !route.stops.id(s.id))) throw ApiError.badRequest("One of those stops doesn't belong to this route");
    const keep = new Set(stops.filter((s) => s.id).map((s) => s.id));
    const removed = route.stops.filter((s) => !keep.has(sid(s)));
    for (const s of removed) {
      if (await TransportAssignment.exists({ route: route._id, stop: s._id, status: "active" })) throw ApiError.conflict(`"${s.name}" still has children assigned to it. Move them to another stop first.`);
    }
    route.stops = stops.map((s) => ({ ...(s.id ? { _id: s.id } : {}), name: s.name, pickupTime: s.pickupTime, dropoffTime: s.dropoffTime }));
  }
  route.set(rest);
  if (route.vehicle) {
    const v = await Vehicle.findById(route.vehicle);
    const taken = await TransportAssignment.countDocuments({ route: route._id, status: "active" });
    if (v && taken > v.capacity) throw ApiError.conflict(`That vehicle only seats ${v.capacity}, but ${taken} children are on this route.`);
  }
  try { await route.save(); } catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a route with that name") : e; }
  res.json({ success: true, message: "Saved", data: { route: await routeOut(route) } });
});

export const noticeRoute = asyncHandler(async (req, res) => {
  const route = await TransportRoute.findById(oid(req.params.id, "Route"));
  if (!route) throw ApiError.notFound("Route not found");
  const r = await noticeToRoute(route, req.body.message);
  res.json({ success: true, message: r.notified ? `Sent to ${r.notified} people` : "Nobody to tell yet", data: r });
});

export const manifest = asyncHandler(async (req, res) => {
  const route = await TransportRoute.findById(oid(req.params.id, "Route"));
  if (!route) throw ApiError.notFound("Route not found");
  const [vehicle, driver, minder, seats, settings] = await Promise.all([
    route.vehicle ? Vehicle.findById(route.vehicle) : null, route.driver ? TransportStaff.findById(route.driver) : null, route.minder ? TransportStaff.findById(route.minder) : null,
    TransportAssignment.find({ route: route._id, status: "active" }).populate({ path: "student", select: "user class guardians", populate: [{ path: "user", select: "firstName lastName" }, { path: "class", select: "name" }, { path: "guardians.parent", select: "firstName lastName phone" }] }),
    SchoolSettings.getSettings(),
  ]);
  const stops = route.stops.map((s) => ({
    name: s.name, pickupTime: s.pickupTime, dropoffTime: s.dropoffTime,
    students: seats.filter((a) => sid(a.stop) === sid(s)).map((a) => ({ name: `${a.student.user.firstName} ${a.student.user.lastName}`, className: a.student.class?.name, direction: a.direction,
      contacts: a.student.guardians.map((g) => ({ name: `${g.parent.firstName} ${g.parent.lastName}`, phone: g.parent.phone })) })).sort((x, y) => x.name.localeCompare(y.name)),
  }));
  const pdf = await renderManifest({ school: { name: settings.schoolName, address: settings.address, phone: settings.phone, email: settings.email }, route: { name: route.name }, vehicle, driver, minder, stops });
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Pick-up-list_${route.name.replace(/[^a-z0-9]+/gi, "-")}.pdf"`, "Content-Length": pdf.length, "Cache-Control": "private, no-store" });
  res.send(pdf);
});

// ── Seats ─────────────────────────────────────────────────────────────────────
export const assignable = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { students: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const taken = await TransportAssignment.find({ status: "active" }).distinct("student");
  const all = await Student.find({ status: "active", _id: { $nin: taken } }).populate({ path: "user", match: { isActive: true }, select: "firstName lastName" }).populate("class", "name");
  const students = all.filter((s) => s.user && (re.test(`${s.user.firstName} ${s.user.lastName}`) || re.test(s.studentId))).slice(0, 12)
    .map((s) => ({ id: sid(s), name: `${s.user.firstName} ${s.user.lastName}`, studentId: s.studentId, className: s.class?.name ?? "" }));
  res.json({ success: true, data: { students } });
});
export const assign = asyncHandler(async (req, res) => {
  const a = await assignStudent(req.body, req.user);
  res.status(201).json({ success: true, message: "Seat given", data: { assignment: { id: sid(a) } } });
});
export const endSeat = asyncHandler(async (req, res) => {
  const a = await TransportAssignment.findById(oid(req.params.id, "Seat"));
  if (!a) throw ApiError.notFound("Seat not found");
  await endAssignment(a);
  res.json({ success: true, message: "Seat ended" });
});

// ── Trips ─────────────────────────────────────────────────────────────────────
const tripOut = async (trip) => {
  const route = await TransportRoute.findById(trip.route).select("name");
  const kids = await Student.find({ _id: { $in: trip.entries.map((e) => e.student) } }).populate("user", "firstName lastName").populate("class", "name");
  const by = new Map(kids.map((k) => [sid(k), k]));
  return { id: sid(trip), route: { id: sid(trip.route), name: route?.name ?? "" }, date: iso(trip.date), direction: trip.direction, status: trip.status, startedAt: trip.startedAt, completedAt: trip.completedAt || null,
    entries: trip.entries.map((e) => ({ studentId: sid(e.student), name: by.get(sid(e.student)) ? `${by.get(sid(e.student)).user.firstName} ${by.get(sid(e.student)).user.lastName}` : "Student", className: by.get(sid(e.student))?.class?.name ?? "", stopName: e.stopName, status: e.status, at: e.at || null })) };
};
const loadTrip = async (id) => { const t = await TransportTrip.findById(oid(id, "Trip")); if (!t) throw ApiError.notFound("Trip not found"); return t; };

export const start = asyncHandler(async (req, res) => {
  const { trip, resumed } = await startTrip({ routeId: oid(req.params.id, "Route"), ...req.body }, req.user);
  res.status(resumed ? 200 : 201).json({ success: true, message: resumed ? "Trip resumed" : "Trip started", data: { trip: await tripOut(trip), resumed } });
});
export const getTrip = asyncHandler(async (req, res) => res.json({ success: true, data: { trip: await tripOut(await loadTrip(req.params.id)) } }));
export const mark = asyncHandler(async (req, res) => {
  const { trip, unchanged } = await markEntry(await loadTrip(req.params.id), req.body.studentId, req.body.status, req.user);
  res.json({ success: true, message: unchanged ? "Already recorded" : "Recorded", data: { trip: await tripOut(trip) } });
});
export const complete = asyncHandler(async (req, res) => {
  const { trip, stillOnBoard } = await completeTrip(await loadTrip(req.params.id), req.body);
  res.json({ success: true, message: "Trip finished", data: { trip: await tripOut(trip), stillOnBoard } });
});
export const routeTrips = asyncHandler(async (req, res) => {
  const trips = await TransportTrip.find({ route: oid(req.params.id, "Route") }).sort({ date: -1, direction: 1 }).limit(14);
  res.json({ success: true, data: { trips: await Promise.all(trips.map(tripOut)) } });
});

// ── Families ──────────────────────────────────────────────────────────────────
export const mine = asyncHandler(async (req, res) => {
  const kids = req.user.role === ROLES.PARENT
    ? await Student.find({ "guardians.parent": req.user._id, status: "active" }).populate("user", "firstName lastName")
    : await Student.find({ user: req.user._id }).populate("user", "firstName lastName");
  const today = schoolToday();
  const children = await Promise.all(kids.map(async (k) => {
    const seat = await TransportAssignment.findOne({ student: k._id, status: "active" });
    const trips = await TransportTrip.find({ "entries.student": k._id }).sort({ date: -1, direction: 1 }).limit(12).populate("route", "name");
    const log = trips.map((t) => { const e = t.entries.find((x) => sid(x.student) === sid(k)); return { date: iso(t.date), direction: t.direction, route: t.route?.name ?? "", stopName: e.stopName, status: e.status, at: e.at || null, tripStatus: t.status }; });
    let route = null;
    if (seat) {
      const r = await TransportRoute.findById(seat.route);
      const [vehicle, driver, minder] = await Promise.all([r.vehicle ? Vehicle.findById(r.vehicle) : null, r.driver ? TransportStaff.findById(r.driver) : null, r.minder ? TransportStaff.findById(r.minder) : null]);
      const stop = r.stops.id(seat.stop);
      route = { name: r.name, direction: seat.direction, stop: { name: stop?.name ?? "", pickupTime: stop?.pickupTime ?? "", dropoffTime: stop?.dropoffTime ?? "" },
        vehicle: vehicle ? { registration: vehicle.registration, name: vehicle.name || "" } : null, driver: driver ? { name: driver.name, phone: driver.phone } : null, minder: minder ? { name: minder.name, phone: minder.phone } : null };
    }
    return { student: { id: sid(k), name: `${k.user.firstName} ${k.user.lastName}` }, route, today: log.filter((l) => l.date === iso(today)), recent: log.filter((l) => l.date !== iso(today)) };
  }));
  res.json({ success: true, data: { children } });
});

