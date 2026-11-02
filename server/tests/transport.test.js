import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Vehicle from "../models/Vehicle.js";
import TransportAssignment from "../models/TransportAssignment.js";
import TransportTrip from "../models/TransportTrip.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { runTransportReminders } from "../services/transport.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const days = (n) => new Date(schoolToday().getTime() + n * DAY);
const ymd = (n) => days(n).toISOString().slice(0, 10);
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const post = (u, path, body = {}) => api().post(`/api/transport${path}`).set(u.h).send(body);
const patch = (u, path, body = {}) => api().patch(`/api/transport${path}`).set(u.h).send(body);
const get = (u, path) => api().get(`/api/transport${path}`).set(u.h);
const note = (u) => Notification.find({ user: u.user._id, category: "transport" }).sort({ createdAt: 1 });
const binary = (req) => req.buffer(true).parse((r, done) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => done(null, Buffer.concat(c))); });

beforeEach(async () => {
  ctx = {
    tm: await as(ROLES.TRANSPORT_MANAGER, { firstName: "Tola", lastName: "Transport" }),
    admin: await as(ROLES.ADMIN),
    teacher: await as(ROLES.TEACHER),
    mumA: await as(ROLES.PARENT, { phone: "08031234567" }),
    mumB: await as(ROLES.PARENT),
    mumC: await as(ROLES.PARENT),
  };
  const kid = async (n, first, parent) => {
    const w = await as(ROLES.STUDENT, { firstName: first, lastName: "Eze", email: `k${n}@students.school.local` });
    w.doc = await Student.create({ user: w.user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: parent.user._id }] });
    return w;
  };
  ctx.ada = await kid(1, "Ada", ctx.mumA);
  ctx.bola = await kid(2, "Bola", ctx.mumB);
  ctx.chi = await kid(3, "Chi", ctx.mumC);

  ctx.bus = (await post(ctx.tm, "/vehicles", { registration: "lag 123 xy", name: "Bus 1", capacity: 2, insuranceExpiry: ymd(200), roadworthinessExpiry: ymd(200) })).body.data.vehicle;
  ctx.driver = (await post(ctx.tm, "/staff", { name: "Mr Segun", kind: "driver", phone: "0803 555 0101", licenceNumber: "DL123", licenceExpiry: ymd(200) })).body.data.person;
  ctx.minder = (await post(ctx.tm, "/staff", { name: "Mrs Kemi", kind: "minder", phone: "0803 555 0202" })).body.data.person;
  const r = await post(ctx.tm, "/routes", { name: "Lekki", vehicle: ctx.bus.id, driver: ctx.driver.id, minder: ctx.minder.id, fee: 60000, stops: [{ name: "Admiralty Way", pickupTime: "06:30", dropoffTime: "15:50" }, { name: "Ikate", pickupTime: "06:45", dropoffTime: "15:35" }, { name: "Jakande", pickupTime: "07:00", dropoffTime: "15:20" }] });
  ctx.route = r.body.data.route;
});

const seat = (kidW, stop = 0, direction = "both", routeId = ctx.route.id) => post(ctx.tm, "/assignments", { studentId: String(kidW.doc._id), routeId, stopId: ctx.route.stops[stop].id, direction });
const start = (direction = "morning", u = ctx.tm) => post(u, `/routes/${ctx.route.id}/trips`, { direction });
const mark = (tripId, kidW, status, u = ctx.tm) => post(u, `/trips/${tripId}/mark`, { studentId: String(kidW.doc._id), status });

describe("access", () => {
  it("only the transport manager and administrators run transport; teachers and families can't", async () => {
    for (const u of [ctx.teacher, ctx.mumA, ctx.ada]) {
      for (const path of ["/overview", "/vehicles", "/routes", "/staff", "/compliance"]) expect((await get(u, path)).status).toBe(403);
    }
    expect((await api().get("/api/transport/overview")).status).toBe(401);
    expect((await get(ctx.admin, "/overview")).status).toBe(200);
    expect((await get(ctx.teacher, "/me")).status).toBe(403);
  });
});

describe("vehicles, drivers and routes", () => {
  it("stores plates in capitals, refuses duplicates and validates", async () => {
    expect(ctx.bus.registration).toBe("LAG 123 XY");
    expect((await post(ctx.tm, "/vehicles", { registration: "LAG 123 XY", capacity: 10 })).status).toBe(409);
    expect((await post(ctx.tm, "/vehicles", { registration: "AB", capacity: 10 })).status).toBe(400);
    expect((await post(ctx.tm, "/vehicles", { registration: "NEW 111 AA", capacity: 0 })).status).toBe(400);
    expect((await post(ctx.tm, "/vehicles", { registration: "NEW 111 AA", capacity: 20, insuranceExpiry: "soon" })).status).toBe(400);
  });

  it("needs a real phone number for drivers", async () => {
    expect((await post(ctx.tm, "/staff", { name: "X", phone: "123" })).status).toBe(400);
    expect((await post(ctx.tm, "/staff", { name: "", phone: "0803 555 0101" })).status).toBe(400);
  });

  it("a route has ordered stops and a crew, drawn from the right lists", async () => {
    expect(ctx.route.stops.map((s) => s.name)).toEqual(["Admiralty Way", "Ikate", "Jakande"]);
    expect(ctx.route).toMatchObject({ vehicle: { registration: "LAG 123 XY" }, driver: { name: "Mr Segun" }, minder: { name: "Mrs Kemi" }, capacity: 2, seats: 0 });
    expect((await post(ctx.tm, "/routes", { name: "Bad crew", driver: ctx.minder.id })).status).toBe(400); // a minder isn't a driver
    expect((await post(ctx.tm, "/routes", { name: "Bad crew", minder: ctx.driver.id })).status).toBe(400);
    expect((await post(ctx.tm, "/routes", { name: "Lekki" })).status).toBe(409);
    expect((await post(ctx.tm, "/routes", { name: "Ghost", vehicle: "64b000000000000000000000" })).status).toBe(400);
  });

  it("editing stops keeps the ones in use and won't drop a stop that has children", async () => {
    await seat(ctx.ada, 1);
    const stops = ctx.route.stops;
    const rename = await patch(ctx.tm, `/routes/${ctx.route.id}`, { stops: [{ id: stops[0].id, name: "Admiralty Way" }, { id: stops[1].id, name: "Ikate (Shoprite)" }, { name: "Chevron" }] });
    expect(rename.status, JSON.stringify(rename.body)).toBe(200);
    expect(rename.body.data.route.stops.map((s) => s.name)).toEqual(["Admiralty Way", "Ikate (Shoprite)", "Chevron"]);
    expect(rename.body.data.route.stops[1].id).toBe(stops[1].id); // same stop, so Ada's seat still points at it
    const drop = await patch(ctx.tm, `/routes/${ctx.route.id}`, { stops: [{ id: stops[0].id, name: "Admiralty Way" }] });
    expect(drop.status).toBe(409);
    expect(drop.body.message).toMatch(/still has children assigned/);
    expect((await patch(ctx.tm, `/routes/${ctx.route.id}`, { stops: [{ id: "64b000000000000000000000", name: "Foreign" }] })).status).toBe(400);
  });

  it("won't shrink a vehicle below the children on its route", async () => {
    await seat(ctx.ada);
    await seat(ctx.bola);
    const res = await patch(ctx.tm, `/vehicles/${ctx.bus.id}`, { capacity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/more children than that/);
  });
});

describe("seats", () => {
  it("gives a child a seat at a stop and tells the family", async () => {
    const res = await seat(ctx.ada, 1);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const [n] = await note(ctx.mumA);
    expect(n.title).toBe("Ada has a seat on the school bus");
    expect(n.body).toBe("Ada is on the Lekki route, picked up at Ikate around 06:45.");
    expect((await get(ctx.tm, `/routes/${ctx.route.id}`)).body.data.roster).toEqual([expect.objectContaining({ direction: "both", student: expect.objectContaining({ name: "Ada Eze" }) })]);
  });

  it("is limited by the bus's seats, and one route per child", async () => {
    await seat(ctx.ada);
    await seat(ctx.bola);
    const full = await seat(ctx.chi);
    expect(full.status).toBe(409);
    expect(full.body.message).toMatch(/bus is full \(2 seats\)/);
    const other = (await post(ctx.tm, "/routes", { name: "Ikoyi", stops: [{ name: "Bar Beach" }] })).body.data.route;
    const twice = await post(ctx.tm, "/assignments", { studentId: String(ctx.ada.doc._id), routeId: other.id, stopId: other.stops[0].id });
    expect(twice.status).toBe(409);
    expect(twice.body.message).toMatch(/already has a seat on the Lekki route/);
  });

  it("two requests for the same child can't both succeed", async () => {
    const rs = await Promise.all([seat(ctx.ada), seat(ctx.ada)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await TransportAssignment.countDocuments({ status: "active" })).toBe(1);
  });

  it("checks the stop, the route and the student", async () => {
    const other = (await post(ctx.tm, "/routes", { name: "Ikoyi", stops: [{ name: "Bar Beach" }] })).body.data.route;
    expect((await post(ctx.tm, "/assignments", { studentId: String(ctx.ada.doc._id), routeId: ctx.route.id, stopId: other.stops[0].id })).status).toBe(400); // another route's stop
    await Student.updateOne({ _id: ctx.chi.doc._id }, { status: "withdrawn" });
    expect((await seat(ctx.chi)).status).toBe(400);
    await patch(ctx.tm, `/routes/${other.id}`, { active: false });
    expect((await post(ctx.tm, "/assignments", { studentId: String(ctx.ada.doc._id), routeId: other.id, stopId: other.stops[0].id })).status).toBe(404);
  });

  it("a retired vehicle can't take new children", async () => {
    await patch(ctx.tm, `/vehicles/${ctx.bus.id}`, { status: "retired" });
    expect((await seat(ctx.ada)).body.message).toMatch(/retired/);
  });

  it("ending a seat frees it, and the seat can then be given again elsewhere", async () => {
    const a = (await seat(ctx.ada)).body.data.assignment.id;
    expect((await api().delete(`/api/transport/assignments/${a}`).set(ctx.tm.h)).status).toBe(200);
    expect((await api().delete(`/api/transport/assignments/${a}`).set(ctx.tm.h)).status).toBe(409);
    expect((await seat(ctx.ada, 2)).status).toBe(201);
  });

  it("finds students who don't have a seat yet", async () => {
    await seat(ctx.ada);
    const names = (await get(ctx.tm, "/students?q=eze")).body.data.students.map((s) => s.name).sort();
    expect(names).toEqual(["Bola Eze", "Chi Eze"]);
    expect((await get(ctx.tm, "/students?q=a")).body.data.students).toEqual([]);
  });
});

describe("a morning trip", () => {
  beforeEach(async () => { await patch(ctx.tm, `/vehicles/${ctx.bus.id}`, { capacity: 5 }); await seat(ctx.ada, 1); await seat(ctx.bola, 0); expect((await seat(ctx.chi, 2, "afternoon")).status).toBe(201); });

  it("lists the morning children in stop order, leaving out afternoon-only seats", async () => {
    const res = await start();
    expect(res.status).toBe(201);
    expect(res.body.data.trip.entries.map((e) => [e.name, e.stopName, e.status])).toEqual([["Bola Eze", "Admiralty Way", "pending"], ["Ada Eze", "Ikate", "pending"]]);
  });

  it("starting twice resumes the same trip", async () => {
    const a = await start();
    const b = await start();
    expect(b.status).toBe(200);
    expect(b.body.data.trip.id).toBe(a.body.data.trip.id);
    expect(b.body.data.resumed).toBe(true);
    expect(await TransportTrip.countDocuments()).toBe(1);
    const rs = await Promise.all([start("afternoon"), start("afternoon")]);
    expect(await TransportTrip.countDocuments({ direction: "afternoon" })).toBe(1);
    expect(rs.every((r) => [200, 201].includes(r.status))).toBe(true);
  });

  it("can't start for a future day", async () => {
    expect((await post(ctx.tm, `/routes/${ctx.route.id}/trips`, { direction: "morning", date: ymd(2) })).status).toBe(400);
  });

  it("tells a parent when their child boards, once, and when the bus arrives", async () => {
    const t = (await start()).body.data.trip;
    expect((await mark(t.id, ctx.ada, "boarded")).status).toBe(200);
    expect((await mark(t.id, ctx.ada, "boarded")).body.message).toBe("Already recorded");
    const boarded = (await note(ctx.mumA)).find((n) => n.title === "Ada is on the bus");
    expect(boarded).toBeTruthy();
    expect(boarded.body).toMatch(/Ada boarded the bus at Ikate at \d\d:\d\d\./);
    const done = await post(ctx.tm, `/trips/${t.id}/complete`);
    expect(done.status).toBe(200);
    expect((await note(ctx.mumA)).map((n) => n.title)).toEqual(["Ada has a seat on the school bus", "Ada is on the bus", "Ada arrived at school"]);
    expect(await note(ctx.mumC)).toHaveLength(1); // only the seat notice: she isn't on the morning trip
  });

  it("tells a parent straight away if their child wasn't at the stop", async () => {
    const t = (await start()).body.data.trip;
    await mark(t.id, ctx.bola, "absent");
    const [n] = (await note(ctx.mumB)).slice(-1);
    expect(n.title).toBe("Bola wasn't at the bus stop");
    await post(ctx.tm, `/trips/${t.id}/complete`);
    expect((await note(ctx.mumB)).map((x) => x.title)).not.toContain("Bola arrived at school"); // never boarded
  });

  it("a mistake can be corrected, but a child can't be dropped on a morning trip", async () => {
    const t = (await start()).body.data.trip;
    await mark(t.id, ctx.ada, "absent");
    expect((await mark(t.id, ctx.ada, "boarded")).status).toBe(200); // she ran for it
    expect((await mark(t.id, ctx.ada, "dropped")).status).toBe(409);
    expect((await mark(t.id, ctx.chi, "boarded")).status).toBe(404); // not on this trip
  });

  it("nothing can be recorded once the trip has finished, and it can't finish twice", async () => {
    const t = (await start()).body.data.trip;
    await post(ctx.tm, `/trips/${t.id}/complete`);
    expect((await mark(t.id, ctx.ada, "boarded")).status).toBe(409);
    expect((await post(ctx.tm, `/trips/${t.id}/complete`)).status).toBe(409);
  });

  it("only the transport team can run it", async () => {
    for (const u of [ctx.teacher, ctx.mumA, ctx.ada]) expect((await start("morning", u)).status).toBe(403);
    expect((await start("morning", ctx.admin)).status).toBe(201);
  });

  it("emails nobody by default, but offers SMS to those who've opted in", async () => {
    await api().patch("/api/notifications/preferences").set(ctx.mumA.h).send({ preferences: { transport: { sms: true } } });
    const t = (await start()).body.data.trip;
    await mark(t.id, ctx.ada, "boarded");
    expect(await Delivery.countDocuments({ user: ctx.mumA.user._id, channel: "email" })).toBe(0);
    const sms = await Delivery.findOne({ user: ctx.mumA.user._id, channel: "sms" });
    expect(sms.body).toMatch(/Ada boarded the school bus at Ikate at \d\d:\d\d\./);
  });
});

describe("an afternoon trip", () => {
  beforeEach(async () => { await patch(ctx.tm, `/vehicles/${ctx.bus.id}`, { capacity: 5 }); await seat(ctx.ada, 1); await seat(ctx.bola, 0); expect((await seat(ctx.chi, 2, "morning")).status).toBe(201); });

  it("visits stops in reverse, and children go from the school to their stop", async () => {
    const t = (await start("afternoon")).body.data.trip;
    expect(t.entries.map((e) => e.name)).toEqual(["Ada Eze", "Bola Eze"]); // Ikate before Admiralty Way on the way home
    await mark(t.id, ctx.ada, "boarded");
    expect((await note(ctx.mumA)).map((n) => n.title)).toContain("Ada is on the bus home");
    await mark(t.id, ctx.ada, "dropped");
    expect((await note(ctx.mumA)).slice(-1)[0].body).toMatch(/Ada got off the bus at Ikate at \d\d:\d\d\./);
    expect((await mark(t.id, ctx.ada, "boarded")).status).toBe(409); // already home
    expect((await mark(t.id, ctx.bola, "dropped")).status).toBe(409); // never boarded
  });

  it("can't finish while children are still on board, unless the manager insists", async () => {
    const t = (await start("afternoon")).body.data.trip;
    await mark(t.id, ctx.ada, "boarded");
    await mark(t.id, ctx.bola, "absent"); // collected by a parent
    const refused = await post(ctx.tm, `/trips/${t.id}/complete`);
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/1 child is still marked as on the bus/);
    const forced = await post(ctx.tm, `/trips/${t.id}/complete`, { force: true });
    expect(forced.status).toBe(200);
    expect(forced.body.data.stillOnBoard).toBe(1);
  });

  it("an afternoon absence isn't an alarm, so parents aren't alerted about it", async () => {
    const t = (await start("afternoon")).body.data.trip;
    await mark(t.id, ctx.bola, "absent");
    expect((await note(ctx.mumB)).map((n) => n.title)).toEqual(["Bola has a seat on the school bus"]);
  });
});

describe("what families see", () => {
  it("a parent sees their child's route, stop, crew, today's journey and recent trips; nobody else's", async () => {
    await seat(ctx.ada, 1);
    await seat(ctx.bola, 0);
    const t = (await start()).body.data.trip;
    await mark(t.id, ctx.ada, "boarded");
    const me = (await get(ctx.mumA, "/me")).body.data.children;
    expect(me).toHaveLength(1);
    expect(me[0].route).toMatchObject({ name: "Lekki", stop: { name: "Ikate", pickupTime: "06:45" }, vehicle: { registration: "LAG 123 XY" }, driver: { name: "Mr Segun", phone: "0803 555 0101" }, minder: { name: "Mrs Kemi" } });
    expect(me[0].today).toEqual([expect.objectContaining({ direction: "morning", status: "boarded", tripStatus: "in_progress" })]);
    expect(JSON.stringify(me)).not.toMatch(/Bola/);
  });

  it("a student sees their own, and a child with no seat gets an honest empty answer", async () => {
    await seat(ctx.ada);
    expect((await get(ctx.ada, "/me")).body.data.children[0].route.name).toBe("Lekki");
    expect((await get(ctx.mumB, "/me")).body.data.children[0].route).toBeNull();
  });
});

describe("notices, pick-up lists and compliance", () => {
  it("a delay notice reaches the families on that route only", async () => {
    await seat(ctx.ada);
    await seat(ctx.bola);
    const other = (await post(ctx.tm, "/routes", { name: "Ikoyi", stops: [{ name: "Bar Beach" }] })).body.data.route;
    await post(ctx.tm, "/assignments", { studentId: String(ctx.chi.doc._id), routeId: other.id, stopId: other.stops[0].id });
    const res = await post(ctx.tm, `/routes/${ctx.route.id}/notice`, { message: "The bus is running 20 minutes late because of traffic." });
    expect(res.body.data.notified).toBe(2);
    expect((await note(ctx.mumA)).map((n) => n.title)).toContain("School bus, Lekki");
    expect((await note(ctx.mumC)).map((n) => n.title)).not.toContain("School bus, Lekki");
    expect((await post(ctx.tm, `/routes/${ctx.route.id}/notice`, { message: "x" })).status).toBe(400);
  });

  it("the pick-up list is a private PDF for the transport team", async () => {
    await seat(ctx.ada, 1);
    const pdf = await binary(api().get(`/api/transport/routes/${ctx.route.id}/manifest.pdf`).set(ctx.tm.h));
    expect(pdf.status).toBe(200);
    expect(pdf.body.slice(0, 5).toString()).toBe("%PDF-");
    expect(pdf.headers["content-disposition"]).toContain("Pick-up-list_Lekki.pdf");
    expect(pdf.headers["cache-control"]).toMatch(/no-store/);
    expect((await binary(api().get(`/api/transport/routes/${ctx.route.id}/manifest.pdf`).set(ctx.mumA.h))).status).toBe(403);
  });

  it("lists documents about to lapse and the routes missing a driver or vehicle", async () => {
    await patch(ctx.tm, `/vehicles/${ctx.bus.id}`, { insuranceExpiry: ymd(10) });
    await post(ctx.tm, "/routes", { name: "Half set up", stops: [] });
    const o = (await get(ctx.tm, "/overview")).body.data;
    expect(o.expiring).toEqual([expect.objectContaining({ what: "Insurance", label: "Bus 1 LAG 123 XY", daysLeft: 10 })]);
    expect(o.needsAttention).toEqual([expect.objectContaining({ name: "Half set up", missing: ["vehicle", "driver", "minder"] })]);
    expect(o.routes).toBe(2);
  });

  it("warns the team 30 and 7 days before, on the day, and weekly after, once each", async () => {
    const set = (n) => Vehicle.updateOne({ _id: ctx.bus.id }, { insuranceExpiry: days(n) });
    for (const [n, expected] of [[30, 1], [29, 1], [7, 2], [3, 2], [0, 3], [-7, 4], [-3, 4]]) {
      await set(n);
      await runTransportReminders();
      await runTransportReminders();
      expect((await note(ctx.tm)).length, `day ${n}`).toBe(expected);
    }
    const titles = (await note(ctx.tm)).map((x) => x.title);
    expect(titles[0]).toBe("Insurance expires in 30 days: Bus 1 LAG 123 XY");
    expect(titles[2]).toBe("Insurance expires today: Bus 1 LAG 123 XY");
    expect((await note(ctx.admin)).length).toBe(4); // administrators are told too
    expect(await note(ctx.teacher)).toHaveLength(0);
  });

  it("retired vehicles and inactive drivers don't raise alarms", async () => {
    await Vehicle.updateOne({ _id: ctx.bus.id }, { insuranceExpiry: days(-5), status: "retired" });
    await patch(ctx.tm, `/staff/${ctx.driver.id}`, { licenceExpiry: ymd(-5), status: "inactive" });
    expect((await get(ctx.tm, "/compliance")).body.data.items).toEqual([]);
  });
});
