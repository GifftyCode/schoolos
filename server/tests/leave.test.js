import { describe, it, expect, beforeEach } from "vitest";
import Staff from "../models/Staff.js";
import LeaveRequest from "../models/LeaveRequest.js";
import CalendarEvent from "../models/CalendarEvent.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const ymd = (d) => new Date(d).toISOString().slice(0, 10);
/** The Monday `weeks` weeks from the coming Monday, so working-day counts never depend on the weekday tests run. */
const monday = (weeks = 1) => {
  let d = schoolToday();
  d = new Date(d.getTime() + ((8 - d.getUTCDay()) % 7 || 7) * DAY);
  return new Date(d.getTime() + (weeks - 1) * 7 * DAY);
};
const at = (base, n) => ymd(new Date(base.getTime() + n * DAY));
const as = async (role, extra, withStaff = true) => {
  const user = await createUser(role, extra);
  const staff = withStaff ? await Staff.create({ user: user._id, staffId: `STF-${Math.random().toString(36).slice(2, 7)}` }) : null;
  return { user, staff, h: bearer((await loginAs(user)).token) };
};
const ask = (u, body = {}) => api().post("/api/leave/requests").set(u.h).send({ type: "annual", startDate: ymd(monday()), endDate: at(monday(), 4), ...body });
const decide = (u, id, body) => api().post(`/api/leave/requests/${id}/decision`).set(u.h).send(body);
const notes = (u) => Notification.find({ user: u.user._id, category: "leave" }).sort({ createdAt: 1 });

beforeEach(async () => {
  ctx = {
    ade: await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" }),
    bisi: await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Teacher" }),
    hr: await as(ROLES.HR_MANAGER, { firstName: "Hope", lastName: "Manager" }),
    admin: await as(ROLES.ADMIN),
    principal: await as(ROLES.PRINCIPAL),
    parent: await as(ROLES.PARENT, {}, false),
    nobody: await as(ROLES.LIBRARIAN, {}, false), // staff role, but no staff profile yet
  };
});

describe("who can use leave", () => {
  it("staff roles only; parents and the signed-out are turned away", async () => {
    expect((await api().get("/api/leave/types").set(ctx.parent.h)).status).toBe(403);
    expect((await api().get("/api/leave/types")).status).toBe(401);
    expect((await api().get("/api/leave/types").set(ctx.ade.h)).status).toBe(200);
  });

  it("someone without a staff profile is told what to do", async () => {
    const res = await ask(ctx.nobody);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/staff profile/);
  });
});

describe("requesting leave", () => {
  it("counts working days, shows the balance, and tells HR (not the requester)", async () => {
    const res = await ask(ctx.ade, { reason: "Family wedding" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.request).toMatchObject({ type: "annual", status: "pending", workingDays: 5, reason: "Family wedding" });
    const bal = await api().get("/api/leave/balance").set(ctx.ade.h);
    expect(bal.body.data.balances.annual).toMatchObject({ entitlement: 20, used: 0, pending: 5, remaining: 15 });
    const [n] = await notes(ctx.hr);
    expect(n.title).toBe("Leave request from Ade Teacher");
    expect(n.body).toMatch(/annual leave, .* \(5 working days\)\. "Family wedding"/);
    expect(n.link).toBe("/dashboard/leave?tab=approvals");
    expect(await notes(ctx.ade)).toHaveLength(0);
    expect(await notes(ctx.admin)).toHaveLength(0); // HR exists, so the admin isn't pinged
  });

  it("falls back to administrators when there is no HR manager", async () => {
    await ctx.hr.user.updateOne({ isActive: false });
    await ask(ctx.ade);
    expect(await notes(ctx.admin)).toHaveLength(1);
  });

  it("weekends and whole-school holidays aren't counted", async () => {
    const m = monday();
    await CalendarEvent.create({ title: "Public holiday", type: "holiday", startDate: new Date(m.getTime() + 2 * DAY), endDate: new Date(m.getTime() + 2 * DAY) });
    const res = await ask(ctx.ade, { startDate: ymd(m), endDate: at(m, 11) }); // two weeks, minus one holiday
    expect(res.body.data.request.workingDays).toBe(9);
    const weekendOnly = await ask(ctx.bisi, { startDate: at(m, 5), endDate: at(m, 6) });
    expect(weekendOnly.status).toBe(400);
    expect(weekendOnly.body.message).toMatch(/no working days/);
  });

  it("checks the dates and the type", async () => {
    expect((await ask(ctx.ade, { startDate: at(monday(), 4), endDate: ymd(monday()) })).body.message).toMatch(/end date can't be before/);
    expect((await ask(ctx.ade, { startDate: at(monday(), -30), endDate: at(monday(), -28) })).body.message).toMatch(/can't start in the past/);
    expect((await ask(ctx.ade, { type: "holiday" })).status).toBe(400);
    expect((await ask(ctx.ade, { startDate: "tomorrow" })).status).toBe(400);
  });

  it("sick leave can be reported a few days late, but not weeks later", async () => {
    const today = schoolToday();
    let past = new Date(today.getTime() - 3 * DAY);
    while ([0, 6].includes(past.getUTCDay())) past = new Date(past.getTime() - DAY);
    expect((await ask(ctx.ade, { type: "sick", startDate: ymd(past), endDate: ymd(past) })).status).toBe(201);
    const old = await ask(ctx.bisi, { type: "sick", startDate: ymd(new Date(today.getTime() - 40 * DAY)), endDate: ymd(new Date(today.getTime() - 39 * DAY)) });
    expect(old.status).toBe(400);
    expect(old.body.message).toMatch(/up to 14 days after the fact/);
  });

  it("can't overlap other leave, pending or approved", async () => {
    await ask(ctx.ade);
    const clash = await ask(ctx.ade, { startDate: at(monday(), 3), endDate: at(monday(), 8) });
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/already have requested leave/);
    expect((await ask(ctx.ade, { startDate: at(monday(), 7), endDate: at(monday(), 11) })).status).toBe(201); // next week is free
  });

  it("can't go beyond the entitlement, counting what's already requested", async () => {
    await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { annual: 8 } });
    expect((await ask(ctx.ade)).status).toBe(201); // 5 of 8
    const over = await ask(ctx.ade, { startDate: ymd(monday(3)), endDate: at(monday(3), 4) });
    expect(over.status).toBe(400);
    expect(over.body.message).toMatch(/5 working days of annual leave in \d{4}, but only 3 are left of the 8 allowed/);
    expect((await ask(ctx.ade, { startDate: ymd(monday(3)), endDate: at(monday(3), 2) })).status).toBe(201); // exactly 3
  });

  it("unpaid leave has no allowance to run out of", async () => {
    expect((await ask(ctx.ade, { type: "unpaid", startDate: ymd(monday()), endDate: at(monday(), 100) })).status).toBe(201);
  });

  it("a request spanning two years is checked against each year", async () => {
    await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { annual: 3 } });
    const res = await ask(ctx.ade, { startDate: "2027-12-27", endDate: "2028-01-07" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/5 working days of annual leave in 2027, but only 3/);
    await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { annual: 5 } });
    const ok = await ask(ctx.ade, { startDate: "2027-12-27", endDate: "2028-01-07" });
    expect(ok.status).toBe(201);
    expect(ok.body.data.request.workingDays).toBe(10);
    expect((await api().get("/api/leave/balance?year=2028").set(ctx.ade.h)).body.data.balances.annual.pending).toBe(5);
  });
});

describe("deciding", () => {
  const pending = async (who = ctx.ade) => (await ask(who)).body.data.request;

  it("HR approves it, the requester is told, and the days count as used", async () => {
    const r = await pending();
    const res = await decide(ctx.hr, r._id, { decision: "approve", note: "Enjoy" });
    expect(res.status).toBe(200);
    expect(res.body.data.request).toMatchObject({ status: "approved", decidedBy: "Hope Manager", decisionNote: "Enjoy" });
    const [n] = await notes(ctx.ade);
    expect(n.title).toBe("Your leave was approved");
    expect(n.body).toMatch(/Annual leave, .*: approved\. Enjoy/);
    const bal = (await api().get("/api/leave/balance").set(ctx.ade.h)).body.data.balances.annual;
    expect([bal.used, bal.pending, bal.remaining]).toEqual([5, 0, 15]);
  });

  it("a rejection needs a reason, frees the days, and tells the requester", async () => {
    const r = await pending();
    expect((await decide(ctx.hr, r._id, { decision: "reject" })).status).toBe(400);
    expect((await decide(ctx.hr, r._id, { decision: "reject", note: "Exams that week" })).status).toBe(200);
    expect((await notes(ctx.ade))[0].title).toBe("Your leave request was declined");
    expect((await api().get("/api/leave/balance").set(ctx.ade.h)).body.data.balances.annual.remaining).toBe(20);
  });

  it("nobody decides their own request, and only approvers decide at all", async () => {
    const mine = (await ask(ctx.hr)).body.data.request;
    const self = await decide(ctx.hr, mine._id, { decision: "approve" });
    expect(self.status).toBe(403);
    expect(self.body.message).toMatch(/can't decide your own/);
    expect((await decide(ctx.admin, mine._id, { decision: "approve" })).status).toBe(200); // someone else can
    const r = await pending();
    for (const u of [ctx.bisi, ctx.ade]) expect((await decide(u, r._id, { decision: "approve" })).status).toBe(403);
    for (const u of [ctx.principal, ctx.admin]) expect((await decide(u, (await pending(ctx.bisi))._id, { decision: "reject", note: "No" })).status).toBe(200);
  });

  it("a request can only be decided once", async () => {
    const r = await pending();
    const rs = await Promise.all([decide(ctx.hr, r._id, { decision: "approve" }), decide(ctx.admin, r._id, { decision: "reject", note: "Nope" })]);
    expect(rs.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await decide(ctx.hr, r._id, { decision: "approve" })).status).toBe(409);
  });

  it("approval re-checks the balance if the policy was tightened meanwhile", async () => {
    const r = await pending();
    await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { annual: 3 } });
    const res = await decide(ctx.hr, r._id, { decision: "approve" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/only 3 are left of the 3 allowed|only 3/);
    expect((await LeaveRequest.findById(r._id)).status).toBe("pending");
  });

  it("unknown requests are not found", async () => {
    expect((await decide(ctx.hr, "64b000000000000000000000", { decision: "approve" })).status).toBe(404);
    expect((await decide(ctx.hr, "nope", { decision: "approve" })).status).toBe(404);
  });
});

describe("cancelling", () => {
  it("a person can withdraw their own pending or future approved leave, and it frees the days", async () => {
    const r = (await ask(ctx.ade)).body.data.request;
    expect((await api().post(`/api/leave/requests/${r._id}/cancel`).set(ctx.ade.h).send({})).status).toBe(200);
    expect((await api().get("/api/leave/balance").set(ctx.ade.h)).body.data.balances.annual.remaining).toBe(20);
    const r2 = (await ask(ctx.ade)).body.data.request;
    await decide(ctx.hr, r2._id, { decision: "approve" });
    expect((await api().post(`/api/leave/requests/${r2._id}/cancel`).set(ctx.ade.h).send({})).status).toBe(200);
    expect((await api().post(`/api/leave/requests/${r2._id}/cancel`).set(ctx.ade.h).send({})).status).toBe(409); // already cancelled
  });

  it("leave that has started can't be cancelled by the person, but HR can revoke it and they're told", async () => {
    const today = schoolToday();
    let start = new Date(today.getTime() - DAY);
    while ([0, 6].includes(start.getUTCDay())) start = new Date(start.getTime() - DAY);
    const r = (await ask(ctx.ade, { type: "sick", startDate: ymd(start), endDate: ymd(start) })).body.data.request;
    await decide(ctx.hr, r._id, { decision: "approve" });
    const own = await api().post(`/api/leave/requests/${r._id}/cancel`).set(ctx.ade.h).send({});
    expect(own.status).toBe(409);
    expect(own.body.message).toMatch(/already started/);
    const revoked = await api().post(`/api/leave/requests/${r._id}/cancel`).set(ctx.hr.h).send({ note: "Recorded in error" });
    expect(revoked.status).toBe(200);
    const titles = (await notes(ctx.ade)).map((n) => n.title);
    expect(titles).toEqual(["Your leave was approved", "Your approved leave was cancelled"]);
  });

  it("other staff can't cancel someone else's leave", async () => {
    const r = (await ask(ctx.ade)).body.data.request;
    expect((await api().post(`/api/leave/requests/${r._id}/cancel`).set(ctx.bisi.h).send({})).status).toBe(403);
  });
});

describe("lists and who's away", () => {
  it("my requests are mine; all requests are for approvers, filterable and paged", async () => {
    await ask(ctx.ade);
    const b = (await ask(ctx.bisi)).body.data.request;
    await decide(ctx.hr, b._id, { decision: "approve" });
    const mine = (await api().get("/api/leave/requests").set(ctx.ade.h)).body.data;
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0].mine).toBe(true);
    expect((await api().get("/api/leave/requests?scope=all").set(ctx.ade.h)).status).toBe(403);
    const all = (await api().get("/api/leave/requests?scope=all").set(ctx.hr.h)).body.data;
    expect(all.items).toHaveLength(2);
    expect(all.items.map((r) => r.staff.name).sort()).toEqual(["Ade Teacher", "Bisi Teacher"]);
    expect((await api().get("/api/leave/requests?scope=all&status=approved").set(ctx.hr.h)).body.data.items).toHaveLength(1);
    expect((await api().get("/api/leave/requests?scope=all&limit=1").set(ctx.hr.h)).body.data.items).toHaveLength(1);
  });

  it("shows who is off on a day: approved only, approvers only", async () => {
    const a = (await ask(ctx.ade)).body.data.request;
    const b = (await ask(ctx.bisi)).body.data.request;
    await decide(ctx.hr, a._id, { decision: "approve" });
    const day = at(monday(), 1);
    const res = await api().get(`/api/leave/away?date=${day}`).set(ctx.principal.h);
    expect(res.body.data.away.map((r) => r.staff.name)).toEqual(["Ade Teacher"]); // Bisi is still pending
    expect((await api().get(`/api/leave/away?date=${at(monday(), 20)}`).set(ctx.hr.h)).body.data.away).toHaveLength(0);
    expect((await api().get(`/api/leave/away?date=${day}`).set(ctx.bisi.h)).status).toBe(403);
    expect((await api().get("/api/leave/away?date=garbage").set(ctx.hr.h)).status).toBe(400);
    expect(b).toBeTruthy();
  });

  it("approvers can see anyone's balance; others only their own", async () => {
    await ask(ctx.ade);
    const other = await api().get(`/api/leave/balance?staffId=${ctx.ade.staff._id}`).set(ctx.hr.h);
    expect(other.body.data.balances.annual.pending).toBe(5);
    const sneaky = await api().get(`/api/leave/balance?staffId=${ctx.ade.staff._id}`).set(ctx.bisi.h);
    expect(sneaky.body.data.balances.annual.pending).toBe(0); // quietly their own
  });
});

describe("the policy", () => {
  it("HR and admins can change entitlements; teachers can't; null removes the limit", async () => {
    expect((await api().put("/api/leave/policy").set(ctx.ade.h).send({ entitlements: { annual: 30 } })).status).toBe(403);
    const res = await api().put("/api/leave/policy").set(ctx.admin.h).send({ entitlements: { annual: 25, sick: null } });
    expect(res.body.data.entitlements).toMatchObject({ annual: 25, sick: null, compassionate: 5 });
    expect((await api().get("/api/leave/policy").set(ctx.ade.h)).body.data.entitlements.annual).toBe(25);
    const types = (await api().get("/api/leave/types").set(ctx.ade.h)).body.data.types;
    expect(types.find((t) => t.id === "sick").entitlement).toBeNull();
    expect((await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { annual: -1 } })).status).toBe(400);
    expect((await api().put("/api/leave/policy").set(ctx.hr.h).send({ entitlements: { surfing: 3 } })).status).toBe(400);
  });
});
