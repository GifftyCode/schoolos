import { describe, it, expect, beforeEach } from "vitest";
import Staff from "../models/Staff.js";
import Compensation from "../models/Compensation.js";
import LeaveRequest from "../models/LeaveRequest.js";
import PayrollRun from "../models/PayrollRun.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { workingDays } from "../services/leave.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const PERIOD = "2026-10";
let ctx;
const binary = (req) => req.buffer(true).parse((r, done) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => done(null, Buffer.concat(c))); });
const as = async (role, extra, n) => {
  const user = await createUser(role, extra);
  const staff = await Staff.create({ user: user._id, staffId: `STF-${n}`, jobTitle: `${role} job` });
  return { user, staff, h: bearer((await loginAs(user)).token) };
};
const pay = (who, over = {}) => Compensation.create({ staff: who.staff._id, effectiveFrom: new Date("2026-01-01"), basic: 200000, housing: 100000, transport: 50000, allowances: [{ name: "Responsibility", amount: 50000 }], createdBy: ctx.hr.user._id, ...over });
const create = (u = ctx.hr, period = PERIOD) => api().post("/api/payroll/runs").set(u.h).send({ period });
const line = (run, who) => run.lines.find((l) => l.staff === String(who.staff._id));
const inbox = (u) => Notification.find({ user: u.user._id, category: "payroll" });

beforeEach(async () => {
  ctx = {
    hr: await as(ROLES.HR_MANAGER, { firstName: "Hope", lastName: "Manager" }, 1),
    admin: await as(ROLES.ADMIN, { firstName: "Adaeze", lastName: "Admin" }, 2),
    accountant: await as(ROLES.ACCOUNTANT, { firstName: "Femi", lastName: "Accounts" }, 3),
    ade: await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" }, 4),
    bisi: await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Teacher" }, 5),
    principal: await as(ROLES.PRINCIPAL, { firstName: "Pat", lastName: "Principal" }, 6),
    parent: await createUser(ROLES.PARENT).then(async (u) => ({ user: u, h: bearer((await loginAs(u)).token) })),
  };
  await pay(ctx.ade);
});

describe("who can see pay", () => {
  it("only HR, administrators and (for runs) the accountant; never principals, teachers or families", async () => {
    for (const u of [ctx.ade, ctx.principal, ctx.parent]) {
      for (const path of ["/api/payroll/runs", "/api/payroll/staff", "/api/payroll/settings"]) expect((await api().get(path).set(u.h)).status).toBe(403);
    }
    expect((await api().get("/api/payroll/runs")).status).toBe(401);
    expect((await api().get("/api/payroll/runs").set(ctx.accountant.h)).status).toBe(200);
    expect((await api().get("/api/payroll/staff").set(ctx.accountant.h)).status).toBe(403); // they see payroll totals, not everyone's salary terms
    expect((await api().get("/api/payroll/staff").set(ctx.hr.h)).status).toBe(200);
  });
});

describe("rates", () => {
  it("start from the current defaults, unconfirmed, and only an administrator can confirm changes", async () => {
    const res = await api().get("/api/payroll/settings").set(ctx.hr.h);
    expect(res.body.data.confirmed).toBe(false);
    expect(res.body.data.settings.bands[0]).toMatchObject({ upTo: 800000, rate: 0 });
    const body = { ...res.body.data.settings, bands: res.body.data.settings.bands.map(({ upTo, rate }) => ({ upTo, rate })) };
    const put = (u, over = {}) => api().put("/api/payroll/settings").set(u.h).send({
      bands: body.bands, pensionEmployeeRate: 8, pensionEmployerRate: 10, nhfRate: 2.5, rentReliefRate: 20, rentReliefCap: 500000, ...over,
    });
    expect((await put(ctx.hr)).status).toBe(403);
    const ok = await put(ctx.admin, { pensionEmployerRate: 12 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.confirmed).toBe(true);
    expect((await api().get("/api/payroll/settings").set(ctx.hr.h)).body.data.settings.pensionEmployerRate).toBe(12);
  });

  it("rejects bands that don't make sense", async () => {
    const send = (bands) => api().put("/api/payroll/settings").set(ctx.admin.h).send({ bands, pensionEmployeeRate: 8, pensionEmployerRate: 10, nhfRate: 2.5, rentReliefRate: 20, rentReliefCap: 500000 });
    expect((await send([{ upTo: 100, rate: 0 }, { upTo: 50, rate: 10 }, { upTo: null, rate: 20 }])).status).toBe(400); // going backwards
    expect((await send([{ upTo: null, rate: 0 }, { upTo: null, rate: 10 }])).status).toBe(400); // open-ended band not last
    expect((await send([{ upTo: 100, rate: 0 }])).status).toBe(400); // no final open band
    expect((await send([{ upTo: null, rate: 150 }])).status).toBe(400);
  });
});

describe("setting pay", () => {
  it("HR records pay from the 1st of a month, and later changes add history", async () => {
    const body = { effectiveFrom: "2026-01-01", basic: 150000, housing: 50000, transport: 30000, allowances: [{ name: "Exam duties", amount: 10000 }], annualRent: 600000 };
    const first = await api().post(`/api/payroll/staff/${ctx.bisi.staff._id}/compensation`).set(ctx.hr.h).send(body);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const raise = await api().post(`/api/payroll/staff/${ctx.bisi.staff._id}/compensation`).set(ctx.hr.h).send({ ...body, effectiveFrom: "2026-09-01", basic: 180000 });
    expect(raise.status).toBe(201);
    const detail = (await api().get(`/api/payroll/staff/${ctx.bisi.staff._id}`).set(ctx.admin.h)).body.data;
    expect(detail.history.map((h) => h.basic)).toEqual([180000, 150000]); // newest first, old one untouched
  });

  it("must begin on the 1st and after the pay already set", async () => {
    const post = (over) => api().post(`/api/payroll/staff/${ctx.ade.staff._id}/compensation`).set(ctx.hr.h).send({ effectiveFrom: "2026-09-01", basic: 250000, ...over });
    expect((await post({ effectiveFrom: "2026-09-15" })).status).toBe(400);
    expect((await post({ effectiveFrom: "2026-01-01" })).status).toBe(400); // not after the existing record
    expect((await post({ basic: 0 })).status).toBe(400);
    expect((await post({ allowances: [{ name: "", amount: 5 }] })).status).toBe(400);
    expect((await post({})).status).toBe(201);
  });

  it("is for HR and administrators only", async () => {
    for (const u of [ctx.accountant, ctx.ade, ctx.principal]) {
      expect((await api().post(`/api/payroll/staff/${ctx.bisi.staff._id}/compensation`).set(u.h).send({ effectiveFrom: "2026-09-01", basic: 1 })).status).toBe(403);
    }
  });

  it("keeps bank and pension details, checking the account number", async () => {
    const put = (body) => api().put(`/api/payroll/staff/${ctx.ade.staff._id}/profile`).set(ctx.hr.h).send(body);
    expect((await put({ accountNumber: "12345" })).status).toBe(400);
    expect((await put({ accountNumber: "0123456789", bankName: "GTBank", accountName: "Ade Teacher", pfa: "Stanbic IBTC Pension", nhf: true })).status).toBe(200);
    expect((await Staff.findById(ctx.ade.staff._id)).payroll).toMatchObject({ accountNumber: "0123456789", nhf: true });
  });
});

describe("a payroll run", () => {
  it("works out each person's pay from their terms and the rates", async () => {
    await pay(ctx.bisi, { basic: 40000, housing: 10000, transport: 5000, allowances: [] });
    const res = await create();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const run = res.body.data.run;
    const ade = line(run, ctx.ade);
    expect(ade).toMatchObject({ gross: 400000, pension: 28000, paye: 49460, net: 322540, employerPension: 35000 });
    const bisi = line(run, ctx.bisi);
    expect(bisi.paye).toBe(0); // under the tax-free band
    expect(run.totals.headcount).toBe(2);
    expect(run.totals.net).toBe(ade.net + bisi.net);
  });

  it("lists people who have no pay set up rather than silently leaving them out", async () => {
    const run = (await create()).body.data.run;
    expect(run.lines).toHaveLength(1);
    const names = run.skipped.map((s) => s.name).sort();
    expect(names).toContain("Bisi Teacher");
    expect(run.skipped.find((s) => s.name === "Bisi Teacher").reason).toMatch(/No pay set up/);
  });

  it("won't start with nobody to pay, or twice for the same month", async () => {
    await Compensation.deleteMany({});
    expect((await create()).status).toBe(400);
    await pay(ctx.ade);
    expect((await create()).status).toBe(201);
    expect((await create(ctx.admin)).status).toBe(409);
    expect((await api().post("/api/payroll/runs").set(ctx.hr.h).send({ period: "2026-13" })).status).toBe(400);
  });

  it("uses the pay in force that month, not a later raise", async () => {
    await pay(ctx.ade, { effectiveFrom: new Date("2026-11-01"), basic: 900000 });
    const ade = line((await create()).body.data.run, ctx.ade);
    expect(ade.basic).toBe(200000);
  });

  it("takes a day's pay off for each approved unpaid leave day", async () => {
    await LeaveRequest.create({ staff: ctx.ade.staff._id, user: ctx.ade.user._id, type: "unpaid", startDate: new Date("2026-10-05"), endDate: new Date("2026-10-06"), days: ["2026-10-05", "2026-10-06"], status: "approved" });
    await LeaveRequest.create({ staff: ctx.ade.staff._id, user: ctx.ade.user._id, type: "unpaid", startDate: new Date("2026-10-12"), endDate: new Date("2026-10-12"), days: ["2026-10-12"], status: "pending" }); // not approved: ignored
    const run = (await create()).body.data.run;
    const days = (await workingDays(new Date("2026-10-01"), new Date("2026-10-31"))).length;
    expect(run.workingDays).toBe(days);
    expect(line(run, ctx.ade)).toMatchObject({ unpaidDays: 2, unpaidLeave: Math.round(((400000 / days) * 2) * 100) / 100 });
  });

  it("one-off earnings and deductions change the pay, and survive a recalculation", async () => {
    const run = (await create()).body.data.run;
    const adj = await api().put(`/api/payroll/runs/${run._id}/lines/${ctx.ade.staff._id}/adjustments`).set(ctx.hr.h).send({ adjustments: [{ label: "Exam marking", amount: 30000 }, { label: "Salary advance", amount: -20000 }] });
    expect(adj.status, JSON.stringify(adj.body)).toBe(200);
    const before = line(adj.body.data.run, ctx.ade);
    expect(before).toMatchObject({ extraEarnings: 30000, otherDeductions: 20000, gross: 430000 });
    const again = (await api().post(`/api/payroll/runs/${run._id}/recalculate`).set(ctx.hr.h)).body.data.run;
    expect(line(again, ctx.ade)).toMatchObject({ net: before.net, extraEarnings: 30000 });
    expect((await api().put(`/api/payroll/runs/${run._id}/lines/${ctx.ade.staff._id}/adjustments`).set(ctx.hr.h).send({ adjustments: [{ label: "Zero", amount: 0 }] })).status).toBe(400);
    expect((await api().put(`/api/payroll/runs/${run._id}/lines/${ctx.bisi.staff._id}/adjustments`).set(ctx.hr.h).send({ adjustments: [] })).status).toBe(404);
  });

  it("recalculating picks up pay corrected since the draft was made", async () => {
    const run = (await create()).body.data.run;
    await pay(ctx.ade, { effectiveFrom: new Date("2026-10-01"), basic: 300000 });
    const again = (await api().post(`/api/payroll/runs/${run._id}/recalculate`).set(ctx.hr.h)).body.data.run;
    expect(line(again, ctx.ade).basic).toBe(300000);
  });

  it("a draft can be deleted", async () => {
    const run = (await create()).body.data.run;
    expect((await api().delete(`/api/payroll/runs/${run._id}`).set(ctx.hr.h)).status).toBe(200);
    expect(await PayrollRun.countDocuments()).toBe(0);
  });
});

describe("approving and paying", () => {
  const approved = async () => {
    const run = (await create()).body.data.run;
    const res = await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    return { id: run._id, res };
  };

  it("someone other than the preparer approves it; HR can't approve at all", async () => {
    const run = (await create()).body.data.run;
    expect((await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.hr.h)).status).toBe(403);
    const own = (await create(ctx.admin, "2026-09")).body.data.run;
    const self = await api().post(`/api/payroll/runs/${own._id}/approve`).set(ctx.admin.h);
    expect(self.status).toBe(403);
    expect(self.body.message).toMatch(/prepared this payroll/);
    expect((await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h)).status).toBe(200);
  });

  it("refuses to approve while someone would be paid a negative amount", async () => {
    const run = (await create()).body.data.run;
    await api().put(`/api/payroll/runs/${run._id}/lines/${ctx.ade.staff._id}/adjustments`).set(ctx.hr.h).send({ adjustments: [{ label: "Big recovery", amount: -900000 }] });
    const res = await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Ade Teacher would be paid a negative amount/);
  });

  it("locks the payroll once approved, and tells staff their payslip is ready without saying how much", async () => {
    const { id } = await approved();
    expect((await api().post(`/api/payroll/runs/${id}/recalculate`).set(ctx.hr.h)).status).toBe(409);
    expect((await api().put(`/api/payroll/runs/${id}/lines/${ctx.ade.staff._id}/adjustments`).set(ctx.hr.h).send({ adjustments: [] })).status).toBe(409);
    expect((await api().delete(`/api/payroll/runs/${id}`).set(ctx.hr.h)).status).toBe(409);
    expect((await api().post(`/api/payroll/runs/${id}/approve`).set(ctx.admin.h)).status).toBe(409);
    const [n] = await inbox(ctx.ade);
    expect(n.title).toBe("Your October 2026 payslip is ready");
    expect(n.body).not.toMatch(/\d{3}/);
    expect(n.link).toBe("/dashboard/payslips");
    expect(await inbox(ctx.bisi)).toHaveLength(0); // not in this run
  });

  it("pay can't be changed retroactively into an approved month", async () => {
    await approved();
    const res = await api().post(`/api/payroll/staff/${ctx.ade.staff._id}/compensation`).set(ctx.hr.h).send({ effectiveFrom: "2026-10-01", basic: 1 });
    expect([400, 409]).toContain(res.status);
    expect((await api().post(`/api/payroll/staff/${ctx.ade.staff._id}/compensation`).set(ctx.hr.h).send({ effectiveFrom: "2026-11-01", basic: 250000 })).status).toBe(201);
  });

  it("the accountant marks it paid, only once and only after approval", async () => {
    const run = (await create()).body.data.run;
    expect((await api().post(`/api/payroll/runs/${run._id}/paid`).set(ctx.accountant.h).send({})).status).toBe(409);
    await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    expect((await api().post(`/api/payroll/runs/${run._id}/paid`).set(ctx.hr.h).send({})).status).toBe(403);
    const paid = await api().post(`/api/payroll/runs/${run._id}/paid`).set(ctx.accountant.h).send({ reference: "BATCH-2026-10", paidAt: "2026-10-28" });
    expect(paid.status).toBe(200);
    expect(paid.body.data.run).toMatchObject({ status: "paid", paymentReference: "BATCH-2026-10" });
    expect((await api().post(`/api/payroll/runs/${run._id}/paid`).set(ctx.accountant.h).send({})).status).toBe(409);
  });
});

describe("bank schedule", () => {
  it("is only for approved runs and lists who is paid what, flagging missing accounts", async () => {
    await api().put(`/api/payroll/staff/${ctx.ade.staff._id}/profile`).set(ctx.hr.h).send({ accountNumber: "0123456789", bankName: "GTBank", accountName: "=HYPERLINK(\"evil\")" });
    const run = (await create()).body.data.run;
    expect((await api().get(`/api/payroll/runs/${run._id}/bank.csv`).set(ctx.accountant.h)).status).toBe(409);
    await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    const res = await api().get(`/api/payroll/runs/${run._id}/bank.csv`).set(ctx.accountant.h);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    const text = res.text.replace(new RegExp(`^${String.fromCharCode(0xfeff)}`), "");
    const rows = text.trim().split("\r\n");
    expect(rows[0]).toBe("Staff ID,Account name,Bank,Account number,Amount (NGN),Narration");
    expect(rows[1]).toContain("0123456789,322540.00,Salary 2026-10");
    expect(rows[1]).toContain(`"'=HYPERLINK(""evil"")"`); // a spreadsheet can't run it as a formula
    expect((await api().get(`/api/payroll/runs/${run._id}/bank.csv`).set(ctx.ade.h)).status).toBe(403);
  });

  it("the run shows which lines have no bank account yet", async () => {
    const run = (await create()).body.data.run;
    expect(line(run, ctx.ade).hasBank).toBe(false);
  });
});

describe("payslips", () => {
  const approve = async () => {
    const run = (await create()).body.data.run;
    await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    return run;
  };

  it("staff see only their own, and only once the payroll is approved", async () => {
    const run = (await create()).body.data.run;
    expect((await api().get("/api/payroll/me/payslips").set(ctx.ade.h)).body.data.payslips).toHaveLength(0); // still a draft
    expect((await binary(api().get(`/api/payroll/me/payslips/${PERIOD}.pdf`).set(ctx.ade.h))).status).toBe(404);
    await api().post(`/api/payroll/runs/${run._id}/approve`).set(ctx.admin.h);
    const mine = (await api().get("/api/payroll/me/payslips").set(ctx.ade.h)).body.data.payslips;
    expect(mine).toEqual([expect.objectContaining({ period: PERIOD, net: 322540, status: "approved" })]);
    expect((await api().get("/api/payroll/me/payslips").set(ctx.bisi.h)).body.data.payslips).toHaveLength(0);
    expect((await api().get("/api/payroll/me/payslips").set(ctx.parent.h)).status).toBe(403);
  });

  it("downloads as a PDF for the person, and for HR and finance, but never for someone else", async () => {
    const run = await approve();
    const own = await binary(api().get(`/api/payroll/me/payslips/${PERIOD}.pdf`).set(ctx.ade.h));
    expect(own.status).toBe(200);
    expect(own.body.slice(0, 5).toString()).toBe("%PDF-");
    expect(own.headers["content-disposition"]).toContain(`Payslip_STF-4_${PERIOD}.pdf`);
    expect(own.headers["cache-control"]).toMatch(/no-store/);
    const hr = await binary(api().get(`/api/payroll/runs/${run._id}/payslips/${ctx.ade.staff._id}.pdf`).set(ctx.hr.h));
    expect(hr.status).toBe(200);
    expect((await binary(api().get(`/api/payroll/me/payslips/${PERIOD}.pdf`).set(ctx.bisi.h))).status).toBe(404); // not in that run
    expect((await binary(api().get(`/api/payroll/runs/${run._id}/payslips/${ctx.ade.staff._id}.pdf`).set(ctx.bisi.h))).status).toBe(403);
    expect((await binary(api().get(`/api/payroll/runs/${run._id}/payslips/${ctx.bisi.staff._id}.pdf`).set(ctx.hr.h))).status).toBe(404);
  });

  it("a payslip never changes after approval, even if the person's details later do", async () => {
    await approve();
    await Staff.updateOne({ _id: ctx.ade.staff._id }, { jobTitle: "Head of Science" });
    const run = await PayrollRun.findOne();
    expect(run.lines[0].jobTitle).toBe("teacher job");
  });
});
