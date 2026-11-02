import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import BoardingAllocation from "../models/BoardingAllocation.js";
import BoardingRoom from "../models/BoardingRoom.js";
import Exeat from "../models/Exeat.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { runBoardingReminders } from "../services/boarding.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let ctx;
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const post = (u, path, body = {}) => api().post(`/api/boarding${path}`).set(u.h).send(body);
const patch = (u, path, body = {}) => api().patch(`/api/boarding${path}`).set(u.h).send(body);
const get = (u, path) => api().get(`/api/boarding${path}`).set(u.h);
const del = (u, path, body = {}) => api().delete(`/api/boarding${path}`).set(u.h).send(body);
const note = (u) => Notification.find({ user: u.user._id, category: "boarding" }).sort({ createdAt: 1 });
const bed = (kid, room = ctx.room1, extra = {}) => post(ctx.admin, "/allocations", { studentId: String(kid.doc._id), roomId: room, ...extra });
const exeat = (u, kid, over = {}) => post(u, "/exeats", { studentId: String(kid.doc._id), type: "weekend", destination: "Home, Lekki", leaveAt: iso(2 * HOUR), returnBy: iso(2 * DAY), ...over });
const approved = async (kid = ctx.ada, over = {}) => {
  const e = (await exeat(ctx.mumA, kid, over)).body.data.exeat;
  await post(ctx.hp, `/exeats/${e.id}/decision`, { decision: "approve" });
  return e;
};

beforeEach(async () => {
  ctx = {
    admin: await as(ROLES.ADMIN),
    principal: await as(ROLES.PRINCIPAL),
    hp: await as(ROLES.TEACHER, { firstName: "Hope", lastName: "Houseparent", phone: "08035550101" }),
    hp2: await as(ROLES.TEACHER, { firstName: "Other", lastName: "Houseparent" }),
    teacher: await as(ROLES.TEACHER),
    mumA: await as(ROLES.PARENT, { firstName: "Ngozi", lastName: "Eze" }),
    mumB: await as(ROLES.PARENT),
    mumC: await as(ROLES.PARENT),
  };
  for (const [i, u] of [ctx.hp, ctx.hp2, ctx.teacher].entries()) await Staff.create({ user: u.user._id, staffId: `STF-${i + 1}` });
  const kid = async (n, first, gender, parent, extra = {}) => {
    const w = await as(ROLES.STUDENT, { firstName: first, lastName: "Eze", email: `k${n}@students.school.local` });
    w.doc = await Student.create({ user: w.user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2012-01-01"), gender, yearGroup: "Year 9", guardians: [{ parent: parent.user._id, relationship: "Mother" }], authorisedPickup: [{ name: "Aunty Bisi", relationship: "Aunt" }], ...extra });
    return w;
  };
  ctx.ada = await kid(1, "Ada", "female", ctx.mumA);
  ctx.bola = await kid(2, "Bola", "female", ctx.mumB);
  ctx.chi = await kid(3, "Chi", "male", ctx.mumC);
  const queens = (await post(ctx.admin, "/houses", { name: "Queen's House", gender: "girls", houseParents: [String(ctx.hp.user._id)], phone: "0803 555 0199" })).body.data.house;
  const kings = (await post(ctx.admin, "/houses", { name: "King's House", gender: "boys", houseParents: [String(ctx.hp2.user._id)] })).body.data.house;
  await post(ctx.admin, `/houses/${queens.id}/rooms`, { rooms: [{ name: "Room 1", beds: 2 }, { name: "Room 2", beds: 4 }] });
  await post(ctx.admin, `/houses/${kings.id}/rooms`, { rooms: [{ name: "Room 1", beds: 3 }] });
  const rooms = await BoardingRoom.find().sort({ name: 1 });
  ctx.queens = queens.id;
  ctx.kings = kings.id;
  ctx.room1 = String(rooms.find((r) => r.name === "Room 1" && String(r.house) === queens.id)._id);
  ctx.room2 = String(rooms.find((r) => r.name === "Room 2")._id);
  ctx.kingsRoom = String(rooms.find((r) => String(r.house) === kings.id)._id);
});

describe("access", () => {
  it("managers see every house, house parents only their own, other staff none, and set-up is for managers", async () => {
    expect((await get(ctx.admin, "/houses")).body.data.houses).toHaveLength(2);
    expect((await get(ctx.principal, "/houses")).body.data.houses).toHaveLength(2);
    expect((await get(ctx.hp, "/houses")).body.data.houses.map((h) => h.name)).toEqual(["Queen's House"]);
    expect((await get(ctx.teacher, "/houses")).body.data.houses).toEqual([]);
    expect((await get(ctx.mumA, "/houses")).status).toBe(403);
    expect((await api().get("/api/boarding/houses")).status).toBe(401);
    for (const u of [ctx.hp, ctx.teacher, ctx.mumA]) expect((await post(u, "/houses", { name: "Nope" })).status).toBe(403);
    expect((await get(ctx.hp, `/houses/${ctx.kings}`)).status).toBe(403); // someone else's house
    expect((await get(ctx.hp, `/houses/${ctx.queens}`)).status).toBe(200);
  });
});

describe("houses and rooms", () => {
  it("validates houses, and house parents must be current staff", async () => {
    expect((await post(ctx.admin, "/houses", { name: "Queen's House" })).status).toBe(409);
    expect((await post(ctx.admin, "/houses", { name: "" })).status).toBe(400);
    expect((await post(ctx.admin, "/houses", { name: "New", houseParents: [String(ctx.mumA.user._id)] })).status).toBe(400);
    expect((await patch(ctx.admin, `/houses/${ctx.queens}`, { phone: "0803 000 0000" })).body.data.house.phone).toBe("0803 000 0000");
    const h = (await get(ctx.admin, "/houses")).body.data.houses.find((x) => x.id === ctx.queens);
    expect(h).toMatchObject({ rooms: 2, beds: 6, occupied: 0, free: 6 });
  });

  it("keeps rooms honest: no duplicates, no shrinking below used beds, no closing while occupied, no deleting used rooms", async () => {
    expect((await post(ctx.admin, `/houses/${ctx.queens}/rooms`, { rooms: [{ name: "Room 1", beds: 2 }] })).status).toBe(409);
    await bed(ctx.ada, ctx.room2, { bed: 3 });
    expect((await patch(ctx.admin, `/rooms/${ctx.room2}`, { beds: 2 })).body.message).toMatch(/Bed 3 is in use/);
    expect((await patch(ctx.admin, `/rooms/${ctx.room2}`, { status: "maintenance" })).status).toBe(409);
    expect((await del(ctx.admin, `/rooms/${ctx.room2}`)).status).toBe(409);
    expect((await del(ctx.admin, `/rooms/${ctx.room1}`)).status).toBe(200); // never used
  });
});

describe("beds", () => {
  it("gives the lowest free bed, or the one asked for, and marks the student a boarder", async () => {
    const a = await bed(ctx.ada);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.data.allocation.bed).toBe(1);
    expect((await bed(ctx.bola)).body.data.allocation.bed).toBe(2);
    expect((await Student.findById(ctx.ada.doc._id)).boardingStatus).toBe("boarding");
    const h = (await get(ctx.admin, `/houses/${ctx.queens}`)).body.data;
    expect(h.rooms[0].occupants.map((o) => [o.bed, o.student.name])).toEqual([[1, "Ada Eze"], [2, "Bola Eze"]]);
  });

  it("refuses a full room, a taken bed, a bed that doesn't exist and the wrong house for the child's gender", async () => {
    await bed(ctx.ada);
    await bed(ctx.bola);
    const extra = await as(ROLES.STUDENT, { email: "x@students.school.local" });
    extra.doc = await Student.create({ user: extra.user._id, studentId: "STU-9", dateOfBirth: new Date("2012-01-01"), gender: "female", yearGroup: "Year 9", guardians: [{ parent: ctx.mumA.user._id }] });
    expect((await bed(extra)).body.message).toMatch(/Room 1 is full/);
    expect((await bed(extra, ctx.room2, { bed: 9 })).body.message).toMatch(/only has 4 beds/);
    await bed(ctx.chi, ctx.kingsRoom, { bed: 2 });
    expect((await bed(extra, ctx.kingsRoom, { bed: 2 })).status).toBe(400); // boys' house, and also taken: gender first
    const boy = await bed(ctx.chi, ctx.kingsRoom);
    expect(boy.status).toBe(409); // already placed
    expect((await post(ctx.admin, "/allocations", { studentId: String(ctx.chi.doc._id), roomId: ctx.kingsRoom, bed: 1 })).body.message).toMatch(/already has a bed in King's House/);
    const c2 = await as(ROLES.STUDENT, { email: "y@students.school.local" });
    c2.doc = await Student.create({ user: c2.user._id, studentId: "STU-10", dateOfBirth: new Date("2012-01-01"), gender: "male", yearGroup: "Year 9", guardians: [{ parent: ctx.mumC.user._id }] });
    expect((await bed(c2, ctx.room2)).body.message).toMatch(/girls' house/);
  });

  it("two requests for one bed, or one child, can't both succeed", async () => {
    const rs = await Promise.all([bed(ctx.ada, ctx.room1, { bed: 1 }), bed(ctx.bola, ctx.room1, { bed: 1 })]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    const twice = await Promise.all([bed(ctx.bola, ctx.room2), bed(ctx.bola, ctx.room2)]);
    expect(twice.filter((r) => r.status === 201).length).toBeLessThanOrEqual(1);
    expect(await BoardingAllocation.countDocuments({ student: ctx.bola.doc._id, status: "active" })).toBeLessThanOrEqual(1);
  });

  it("moves a child to another bed, keeping the old one if the move fails", async () => {
    const a = (await bed(ctx.ada)).body.data.allocation;
    const moved = await post(ctx.admin, `/allocations/${a.id}/move`, { roomId: ctx.room2, bed: 2 });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect((await BoardingAllocation.findById(a.id)).status).toBe("ended");
    expect(await BoardingAllocation.countDocuments({ student: ctx.ada.doc._id, status: "active" })).toBe(1);
    const b = (await BoardingAllocation.findOne({ student: ctx.ada.doc._id, status: "active" }));
    await bed(ctx.bola, ctx.room2, { bed: 3 });
    const fail = await post(ctx.admin, `/allocations/${b._id}/move`, { roomId: ctx.room2, bed: 3 });
    expect(fail.status).toBe(409);
    expect((await BoardingAllocation.findById(b._id)).status).toBe("active"); // still where they were
  });

  it("giving up a bed makes the child a day student again, and lets others search for the unplaced", async () => {
    const a = (await bed(ctx.ada)).body.data.allocation;
    expect((await get(ctx.admin, "/students?q=eze")).body.data.students.map((s) => s.name).sort()).toEqual(["Bola Eze", "Chi Eze"]);
    expect((await del(ctx.admin, `/allocations/${a.id}`)).status).toBe(200);
    expect((await Student.findById(ctx.ada.doc._id)).boardingStatus).toBe("day");
    expect((await del(ctx.admin, `/allocations/${a.id}`)).status).toBe(409);
    expect((await get(ctx.admin, "/students?q=eze")).body.data.students).toHaveLength(3);
    expect((await get(ctx.hp, "/students?q=eze")).status).toBe(403);
  });
});

describe("exeat requests", () => {
  beforeEach(async () => { await bed(ctx.ada); await bed(ctx.bola, ctx.room2); });

  it("a parent asks for their own boarder, and the house parent is told", async () => {
    const res = await exeat(ctx.mumA, ctx.ada, { reason: "Family wedding" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.exeat).toMatchObject({ status: "pending", student: { name: "Ada Eze" }, house: { name: "Queen's House" }, destination: "Home, Lekki" });
    const [n] = await note(ctx.hp);
    expect(n.title).toBe("Exeat request for Ada");
    expect(n.body).toMatch(/Ada to Home, Lekki from .* until .* \(Family wedding\)\./);
    expect(await note(ctx.hp2)).toHaveLength(0); // the other house's parent isn't bothered
  });

  it("only for a boarder, only by their own family, and with sensible times", async () => {
    expect((await exeat(ctx.mumC, ctx.chi)).body.message).toMatch(/isn't a boarder/);
    expect((await exeat(ctx.mumB, ctx.ada)).status).toBe(403);
    expect((await exeat(ctx.mumA, ctx.ada, { leaveAt: iso(-5 * HOUR) })).body.message).toMatch(/already passed/);
    expect((await exeat(ctx.mumA, ctx.ada, { returnBy: iso(HOUR) })).body.message).toMatch(/after the leaving time/);
    expect((await exeat(ctx.mumA, ctx.ada, { returnBy: iso(60 * DAY) })).body.message).toMatch(/at most 45 days/);
    expect((await exeat(ctx.mumA, ctx.ada, { leaveAt: "tomorrow" })).status).toBe(400);
    expect((await exeat(ctx.teacher, ctx.ada)).status).toBe(403); // a teacher with no house
  });

  it("can't overlap another exeat for the same child", async () => {
    await exeat(ctx.mumA, ctx.ada);
    const clash = await exeat(ctx.mumA, ctx.ada, { leaveAt: iso(DAY), returnBy: iso(3 * DAY) });
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/already an exeat/);
    expect((await exeat(ctx.mumA, ctx.ada, { leaveAt: iso(5 * DAY), returnBy: iso(7 * DAY) })).status).toBe(201);
  });

  it("the house parent decides: approve or decline (with a reason), once, and the family is told", async () => {
    const e = (await exeat(ctx.mumA, ctx.ada)).body.data.exeat;
    expect((await post(ctx.hp2, `/exeats/${e.id}/decision`, { decision: "approve" })).status).toBe(403);
    expect((await post(ctx.mumA, `/exeats/${e.id}/decision`, { decision: "approve" })).status).toBe(403);
    expect((await post(ctx.hp, `/exeats/${e.id}/decision`, { decision: "reject" })).status).toBe(400);
    const ok = await post(ctx.hp, `/exeats/${e.id}/decision`, { decision: "approve", note: "Safe travels" });
    expect(ok.body.data.exeat).toMatchObject({ status: "approved", decidedBy: "Hope Houseparent" });
    expect((await note(ctx.mumA)).at(-1)).toMatchObject({ title: "Exeat approved for Ada" });
    expect((await post(ctx.hp, `/exeats/${e.id}/decision`, { decision: "reject", note: "Changed my mind" })).status).toBe(409);
    const e2 = (await exeat(ctx.mumB, ctx.bola)).body.data.exeat;
    expect((await post(ctx.admin, `/exeats/${e2.id}/decision`, { decision: "reject", note: "Exams next week" })).status).toBe(200); // managers can decide any
    expect((await note(ctx.mumB)).at(-1)).toMatchObject({ title: "Exeat declined for Bola", body: expect.stringContaining("Exams next week") });
  });

  it("a house parent can arrange one on a family's behalf, already approved", async () => {
    const res = await exeat(ctx.hp, ctx.ada, { approved: true, type: "medical" });
    expect(res.body.data.exeat.status).toBe("approved");
    expect((await note(ctx.mumA)).at(-1).title).toBe("Exeat approved for Ada");
    expect((await exeat(ctx.hp2, ctx.bola)).status).toBe(403); // not their house
  });

  it("can be withdrawn before the child leaves, by the family or the house", async () => {
    const e = (await exeat(ctx.mumA, ctx.ada)).body.data.exeat;
    expect((await post(ctx.mumB, `/exeats/${e.id}/cancel`)).status).toBe(403);
    expect((await post(ctx.mumA, `/exeats/${e.id}/cancel`)).body.data.exeat.status).toBe("cancelled");
    expect((await post(ctx.mumA, `/exeats/${e.id}/cancel`)).status).toBe(409);
  });
});

describe("leaving and returning", () => {
  beforeEach(async () => { await bed(ctx.ada); await bed(ctx.bola, ctx.room2); });
  const out = (id, body, u = ctx.hp) => post(u, `/exeats/${id}/out`, body);

  it("signs a child out to someone on their list, and tells the family who took them", async () => {
    const e = await approved();
    const res = await out(e.id, { name: "aunty bisi", relationship: "Aunt", phone: "0803 111 2222" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.exeat).toMatchObject({ status: "out", collectedBy: { name: "aunty bisi", onList: true } });
    const n = (await note(ctx.mumA)).at(-1);
    expect(n.title).toBe("Ada has left school");
    expect(n.body).toMatch(/left school at \d\d:\d\d with aunty bisi \(Aunt\)\. Expected back by/);
    expect((await out(e.id, { name: "Aunty Bisi" })).status).toBe(409); // already out
  });

  it("a guardian's own name is recognised; a stranger needs the house parent to confirm, and the family is told so", async () => {
    const e = await approved();
    const stranger = await out(e.id, { name: "Mr Unknown", relationship: "Friend" });
    expect(stranger.status).toBe(409);
    expect(stranger.body.message).toMatch(/isn't one of this child's guardians or on their authorised pick-up list/);
    expect((await Exeat.findById(e.id)).status).toBe("approved");
    const ok = await out(e.id, { name: "Mr Unknown", relationship: "Friend", confirmUnlisted: true });
    expect(ok.body.data.exeat.collectedBy.onList).toBe(false);
    expect((await note(ctx.mumA)).at(-1).body).toMatch(/wasn't on the authorised list/);
    const e2 = (await exeat(ctx.mumB, ctx.bola)).body.data.exeat;
    await post(ctx.hp, `/exeats/${e2.id}/decision`, { decision: "approve" });
    expect((await out(e2.id, { name: "Ngozi Eze" })).status).toBe(409); // Ngozi is Ada's mother, not Bola's
  });

  it("needs approval first, won't release a child days early, and is the house's job only", async () => {
    const pending = (await exeat(ctx.mumA, ctx.ada)).body.data.exeat;
    expect((await out(pending.id, { name: "Aunty Bisi" })).body.message).toMatch(/hasn't been approved/);
    await post(ctx.hp, `/exeats/${pending.id}/cancel`);
    const later = await approved(ctx.ada, { leaveAt: iso(3 * DAY), returnBy: iso(5 * DAY) });
    expect((await out(later.id, { name: "Aunty Bisi" })).body.message).toMatch(/more than a few hours early/);
    expect((await out(later.id, { name: "Aunty Bisi" }, ctx.hp2)).status).toBe(403);
    expect((await out(later.id, { name: "Aunty Bisi" }, ctx.mumA)).status).toBe(403);
    expect((await out(later.id, { name: "" })).status).toBe(400);
  });

  it("signs them back in, noting lateness, and tells the family", async () => {
    const e = await approved();
    await out(e.id, { name: "Aunty Bisi" });
    const back = await post(ctx.hp, `/exeats/${e.id}/in`);
    expect(back.body.message).toBe("Signed back in");
    expect(back.body.data.exeat.status).toBe("returned");
    expect((await note(ctx.mumA)).at(-1).title).toBe("Ada is back at school");
    expect((await post(ctx.hp, `/exeats/${e.id}/in`)).status).toBe(409);

    // Back after the agreed time is noted as late, still welcomed back.
    const e2 = (await exeat(ctx.mumB, ctx.bola, { leaveAt: iso(HOUR), returnBy: iso(3 * HOUR) })).body.data.exeat;
    await post(ctx.hp, `/exeats/${e2.id}/decision`, { decision: "approve" });
    await post(ctx.hp, `/exeats/${e2.id}/out`, { name: "Aunty Bisi" });
    await Exeat.updateOne({ _id: e2.id }, { returnBy: new Date(Date.now() - HOUR) });
    expect((await post(ctx.hp, `/exeats/${e2.id}/in`)).body.message).toBe("Signed back in (late)");
    expect((await note(ctx.mumB)).at(-1).body).toMatch(/\(after the agreed time\)/);
  });

  it("can't be cancelled once the child has left", async () => {
    const e = await approved();
    await out(e.id, { name: "Aunty Bisi" });
    const res = await post(ctx.mumA, `/exeats/${e.id}/cancel`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/already left/);
  });

  it("lists exeats by who is asking, with overdue flagged", async () => {
    const e = await approved();
    await out(e.id, { name: "Aunty Bisi" });
    await Exeat.updateOne({ _id: e.id }, { returnBy: new Date(Date.now() - HOUR) });
    await exeat(ctx.mumB, ctx.bola);
    const house = (await get(ctx.hp, "/exeats")).body.data.exeats;
    expect(house.map((x) => x.student.name).sort()).toEqual(["Ada Eze", "Bola Eze"]);
    expect(house.find((x) => x.student.name === "Ada Eze")).toMatchObject({ status: "out", overdue: true });
    expect((await get(ctx.hp, "/exeats?status=overdue")).body.data.exeats).toHaveLength(1);
    expect((await get(ctx.hp, "/exeats?status=pending")).body.data.exeats).toHaveLength(1);
    expect((await get(ctx.mumA, "/exeats")).body.data.exeats.map((x) => x.student.name)).toEqual(["Ada Eze"]);
    expect((await get(ctx.hp2, "/exeats")).body.data.exeats).toEqual([]);
    expect((await get(ctx.hp2, `/exeats?house=${ctx.queens}`)).status).toBe(403);
  });
});

describe("roll calls", () => {
  beforeEach(async () => { await bed(ctx.ada); await bed(ctx.bola, ctx.room2); });
  const roll = (u = ctx.hp, body = { session: "lights_out" }, house = ctx.queens) => post(u, `/houses/${house}/rolls`, body);

  it("starts with everyone in bed order, and children already on exeat marked as away", async () => {
    const e = await approved();
    await post(ctx.hp, `/exeats/${e.id}/out`, { name: "Aunty Bisi" });
    const res = await roll();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.roll.entries.map((x) => [x.name, x.bed, x.status])).toEqual([["Ada Eze", "Room 1, bed 1", "exeat"], ["Bola Eze", "Room 2, bed 1", "pending"]]);
  });

  it("starting twice resumes the same roll; the future is refused; only the house's own staff can run it", async () => {
    const a = await roll();
    const b = await roll();
    expect(b.status).toBe(200);
    expect(b.body.data.roll.id).toBe(a.body.data.roll.id);
    expect((await roll(ctx.hp, { session: "lights_out", date: new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10) })).status).toBe(400);
    expect((await roll(ctx.hp2)).status).toBe(403);
    expect((await roll(ctx.admin)).status).toBe(200);
    expect((await roll(ctx.teacher)).status).toBe(403);
    expect((await roll(ctx.hp, { session: "midnight" })).status).toBe(400);
  });

  it("an absence alerts the family and the house staff at once; finding them says so", async () => {
    const r = (await roll()).body.data.roll;
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "absent" });
    const n = (await note(ctx.mumA)).at(-1);
    expect(n.title).toBe("Ada wasn't in the house at lights out");
    expect(n.body).toMatch(/house staff are looking into it/);
    expect((await note(ctx.hp)).map((x) => x.title)).toEqual([]); // the person marking isn't told about their own entry
    // The marker is the house's only house parent, so a manager is told instead: someone else always knows.
    expect((await note(ctx.admin)).at(-1).title).toBe("Ada is missing at lights out");
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "present" });
    expect((await note(ctx.mumA)).at(-1).title).toBe("Ada has been found");
    expect((await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "present" })).body.message).toBe("Recorded");
    expect((await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.chi.doc._id), status: "present" })).status).toBe(404);
  });

  it("notifies other house staff when someone is missing", async () => {
    await patch(ctx.admin, `/houses/${ctx.queens}`, { houseParents: [String(ctx.hp.user._id), String(ctx.hp2.user._id)] });
    const r = (await roll()).body.data.roll;
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.bola.doc._id), status: "absent" });
    expect((await note(ctx.hp2)).at(-1).title).toBe("Bola is missing at lights out");
  });

  it("can't finish with children unchecked unless forced, and nothing changes after it has finished", async () => {
    const r = (await roll()).body.data.roll;
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "present" });
    const refused = await post(ctx.hp, `/rolls/${r.id}/complete`);
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/1 student hasn't been checked yet/);
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.bola.doc._id), status: "present" });
    expect((await post(ctx.hp, `/rolls/${r.id}/complete`)).body.data.unchecked).toBe(0);
    expect((await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "absent" })).status).toBe(409);
    expect((await post(ctx.hp, `/rolls/${r.id}/complete`)).status).toBe(409);
    const summary = (await get(ctx.hp, `/houses/${ctx.queens}/rolls`)).body.data.rolls[0];
    expect(summary).toMatchObject({ session: "lights_out", status: "completed", total: 2, present: 2, absent: 0 });
  });
});

describe("visitors", () => {
  beforeEach(async () => { await bed(ctx.ada); });
  const visit = (body, u = ctx.hp) => post(u, `/houses/${ctx.queens}/visitors`, { studentId: String(ctx.ada.doc._id), ...body });

  it("lets a guardian or listed person in, and asks the house parent to confirm anyone else, telling the family", async () => {
    expect((await visit({ visitorName: "Ngozi Eze", relationship: "Mother" })).body.data.visitor.onList).toBe(true);
    expect((await visit({ visitorName: "Aunty Bisi" })).status).toBe(201);
    expect(await note(ctx.mumA)).toHaveLength(0); // listed visitors aren't news
    const stranger = await visit({ visitorName: "Mr Unknown", relationship: "Friend" });
    expect(stranger.status).toBe(409);
    expect((await visit({ visitorName: "Mr Unknown", relationship: "Friend", confirmUnlisted: true })).status).toBe(201);
    expect((await note(ctx.mumA)).at(-1)).toMatchObject({ title: "Ada had a visitor", body: expect.stringContaining("weren't on Ada's authorised list") });
  });

  it("only for a boarder in that house who is actually at school, and only that house's staff", async () => {
    expect((await visit({ visitorName: "Ngozi Eze" }, ctx.hp2)).status).toBe(403);
    expect((await post(ctx.hp, `/houses/${ctx.queens}/visitors`, { studentId: String(ctx.chi.doc._id), visitorName: "Anyone" })).status).toBe(400);
    const e = await approved();
    await post(ctx.hp, `/exeats/${e.id}/out`, { name: "Aunty Bisi" });
    expect((await visit({ visitorName: "Ngozi Eze" })).body.message).toMatch(/away from school/);
  });

  it("signs out once and lists recent visits", async () => {
    const v = (await visit({ visitorName: "Ngozi Eze" })).body.data.visitor;
    expect((await post(ctx.hp, `/visitors/${v.id}/leave`)).status).toBe(200);
    expect((await post(ctx.hp, `/visitors/${v.id}/leave`)).status).toBe(409);
    expect((await post(ctx.hp2, `/visitors/${v.id}/leave`)).status).toBe(403);
    const list = (await get(ctx.hp, `/houses/${ctx.queens}/visitors`)).body.data.visitors;
    expect(list[0]).toMatchObject({ visitorName: "Ngozi Eze", student: { name: "Ada Eze" } });
    expect(list[0].leftAt).toBeTruthy();
    expect((await get(ctx.hp2, `/houses/${ctx.queens}/visitors`)).status).toBe(403);
  });
});

describe("overview and what a parent sees", () => {
  beforeEach(async () => { await bed(ctx.ada); await bed(ctx.bola, ctx.room2); });

  it("counts beds, who's away, requests waiting, and tonight's rolls for the houses someone runs", async () => {
    const e = await approved();
    await post(ctx.hp, `/exeats/${e.id}/out`, { name: "Aunty Bisi" });
    await exeat(ctx.mumB, ctx.bola);
    await post(ctx.hp, `/houses/${ctx.queens}/rolls`, { session: "evening" });
    const o = (await get(ctx.hp, "/overview")).body.data;
    expect(o).toMatchObject({ pendingExeats: 1, away: 1, overdue: 0, manager: false });
    expect(o.houses).toEqual([expect.objectContaining({ name: "Queen's House", beds: 6, occupied: 2, free: 4, away: 1, rollsToday: [{ session: "evening", status: "in_progress" }] })]);
    expect((await get(ctx.admin, "/overview")).body.data.houses).toHaveLength(2);
  });

  it("a parent sees the house, room, who to call, exeats and the last roll call, but only for their own child", async () => {
    const r = (await post(ctx.hp, `/houses/${ctx.queens}/rolls`, { session: "lights_out" })).body.data.roll;
    await post(ctx.hp, `/rolls/${r.id}/mark`, { studentId: String(ctx.ada.doc._id), status: "present" });
    await exeat(ctx.mumA, ctx.ada);
    const me = (await get(ctx.mumA, "/me")).body.data.children;
    expect(me).toHaveLength(1);
    expect(me[0]).toMatchObject({ boarder: true, house: { name: "Queen's House", phone: "0803 555 0199" }, room: "Room 1", bed: 1, houseParents: [{ name: "Hope Houseparent", phone: "08035550101" }], lastRoll: { session: "lights_out", status: "present" } });
    expect(me[0].exeats).toHaveLength(1);
    expect(JSON.stringify(me)).not.toMatch(/Bola/);
    expect((await get(ctx.mumC, "/me")).body.data.children).toEqual([expect.objectContaining({ boarder: false })]);
    expect((await get(ctx.hp, "/me")).status).toBe(403);
  });
});

describe("reminders", () => {
  beforeEach(async () => { await bed(ctx.ada); });

  it("chases a child who is overdue back, once a day, telling the family and the house", async () => {
    const e = await approved();
    await post(ctx.hp, `/exeats/${e.id}/out`, { name: "Aunty Bisi" });
    await Exeat.updateOne({ _id: e.id }, { returnBy: new Date(Date.now() - 3 * HOUR) });
    await runBoardingReminders();
    await runBoardingReminders();
    expect((await note(ctx.mumA)).filter((n) => n.title === "Ada is overdue back at school")).toHaveLength(1);
    expect((await note(ctx.hp)).filter((n) => n.title === "Ada is overdue from exeat")).toHaveLength(1);
  });

  it("warns the family the day before a child is due back, and not for children who are back", async () => {
    const e = await approved(ctx.ada, { leaveAt: iso(HOUR), returnBy: iso(10 * HOUR) });
    await post(ctx.hp, `/exeats/${e.id}/out`, { name: "Aunty Bisi" });
    await runBoardingReminders();
    await runBoardingReminders();
    expect((await note(ctx.mumA)).filter((n) => n.title === "Ada is due back soon")).toHaveLength(1);
    await post(ctx.hp, `/exeats/${e.id}/in`);
    const before = (await note(ctx.mumA)).length;
    await runBoardingReminders();
    expect((await note(ctx.mumA)).length).toBe(before);
  });
});
