import { describe, it, expect, beforeEach } from "vitest";
import InventoryItem from "../models/InventoryItem.js";
import StockMovement from "../models/StockMovement.js";
import Requisition from "../models/Requisition.js";
import Notification from "../models/Notification.js";
import Asset from "../models/Asset.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { runInventoryReminders } from "../services/inventory.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const days = (n) => new Date(schoolToday().getTime() + n * DAY);
const ymd = (n) => days(n).toISOString().slice(0, 10);
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const post = (u, path, body = {}) => api().post(`/api/inventory${path}`).set(u.h).send(body);
const patch = (u, path, body = {}) => api().patch(`/api/inventory${path}`).set(u.h).send(body);
const get = (u, path) => api().get(`/api/inventory${path}`).set(u.h);
const note = (u) => Notification.find({ user: u.user._id, category: "inventory" }).sort({ createdAt: 1 });
const item = (over = {}) => post(ctx.keeper, "/items", { name: "Exercise books (80 pages)", category: "Stationery", unit: "books", quantity: 100, reorderLevel: 20, unitCost: 150, ...over });
const asset = (over = {}) => post(ctx.keeper, "/assets", { name: "Dell Latitude laptop", category: "IT", serialNumber: "SN-1001", purchasePrice: 450000, location: "Staff room", ...over });

beforeEach(async () => {
  ctx = {
    keeper: await as(ROLES.STOREKEEPER, { firstName: "Segun", lastName: "Store" }),
    admin: await as(ROLES.ADMIN),
    teacher: await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" }),
    teacher2: await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Teacher" }),
    principal: await as(ROLES.PRINCIPAL),
    parent: await as(ROLES.PARENT),
  };
});

describe("access", () => {
  it("only the storekeeper and administrators run the stores; every staff member can request supplies; families can't", async () => {
    for (const u of [ctx.teacher, ctx.principal, ctx.parent]) {
      for (const path of ["/overview", "/items", "/assets", "/suppliers", "/movements", "/items.csv"]) expect((await get(u, path)).status).toBe(403);
      expect((await post(u, "/items", { name: "x" })).status).toBe(403);
    }
    expect((await api().get("/api/inventory/overview")).status).toBe(401);
    for (const u of [ctx.keeper, ctx.admin]) expect((await get(u, "/overview")).status).toBe(200);
    for (const u of [ctx.teacher, ctx.principal, ctx.keeper]) expect((await get(u, "/catalogue")).status).toBe(200);
    expect((await get(ctx.parent, "/catalogue")).status).toBe(403);
  });
});

describe("stock items", () => {
  it("gets a SKU, records its opening stock, and validates", async () => {
    const res = await item();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.item).toMatchObject({ sku: "INV-0001", quantity: 100, value: 15000, low: false });
    expect((await item({ name: "Chalk" })).body.data.item.sku).toBe("INV-0002");
    const moves = await StockMovement.find({ item: res.body.data.item.id });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ type: "received", delta: 100, balanceAfter: 100, reason: "Opening stock" });
    expect((await item({ name: "" })).status).toBe(400);
    expect((await item({ quantity: -5 })).status).toBe(400);
    expect((await item({ supplier: "64b000000000000000000000" })).status).toBe(400);
  });

  it("can be searched, filtered to what's running low, and edited", async () => {
    const a = (await item()).body.data.item;
    await item({ name: "Whiteboard markers", category: "Stationery", quantity: 5, reorderLevel: 10 });
    await item({ name: "Floor cleaner", category: "Cleaning", quantity: 30, reorderLevel: 5, unit: "litres" });
    expect((await get(ctx.keeper, "/items")).body.data.items).toHaveLength(3);
    expect((await get(ctx.keeper, "/items?q=marker")).body.data.items.map((i) => i.name)).toEqual(["Whiteboard markers"]);
    expect((await get(ctx.keeper, "/items?q=.*")).body.data.items).toHaveLength(0); // literal search
    expect((await get(ctx.keeper, "/items?category=Cleaning")).body.data.items).toHaveLength(1);
    expect((await get(ctx.keeper, "/items?low=true")).body.data.items.map((i) => i.name)).toEqual(["Whiteboard markers"]);
    expect((await get(ctx.keeper, "/items")).body.data.categories).toEqual(["Cleaning", "Stationery"]);
    expect((await patch(ctx.keeper, `/items/${a.id}`, { reorderLevel: 120 })).body.data.item.low).toBe(true);
    await patch(ctx.keeper, `/items/${a.id}`, { active: false });
    expect((await get(ctx.keeper, "/items")).body.data.items).toHaveLength(2);
    expect((await get(ctx.keeper, "/items?active=all")).body.data.items).toHaveLength(3);
  });

  it("exports a spreadsheet that can't run formulas", async () => {
    await item({ name: "=HYPERLINK(\"evil\")", quantity: 3, unitCost: 10 });
    const res = await get(ctx.keeper, "/items.csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.text).toContain(`"'=HYPERLINK(""evil"")"`);
    expect(res.text).toContain("SKU,Item,Category,Unit,Location,Quantity,Reorder level,Unit cost,Value,Supplier");
  });
});

describe("moving stock", () => {
  it("receiving adds to the count, updates the cost and supplier, and leaves a record", async () => {
    const i = (await item()).body.data.item;
    const sup = (await post(ctx.keeper, "/suppliers", { name: "Lagos Stationers", phone: "0803 555 0101" })).body.data.supplier;
    const res = await post(ctx.keeper, `/items/${i.id}/receive`, { quantity: 50, unitCost: 160, supplierId: sup.id, reference: "DN-77" });
    expect(res.body.data).toMatchObject({ balanceAfter: 150, item: { quantity: 150, unitCost: 160 } });
    const detail = (await get(ctx.keeper, `/items/${i.id}`)).body.data;
    expect(detail.movements[0]).toMatchObject({ type: "received", delta: 50, balanceAfter: 150, reference: "DN-77", supplier: "Lagos Stationers", unitCost: 160, by: "Segun Store" });
  });

  it("issuing needs a destination and can never take more than is there", async () => {
    const i = (await item({ quantity: 10 })).body.data.item;
    expect((await post(ctx.keeper, `/items/${i.id}/issue`, { quantity: 3 })).status).toBe(400);
    expect((await post(ctx.keeper, `/items/${i.id}/issue`, { quantity: 3, to: "Year 7 class" })).body.data.balanceAfter).toBe(7);
    const over = await post(ctx.keeper, `/items/${i.id}/issue`, { quantity: 8, to: "Year 8" });
    expect(over.status).toBe(409);
    expect(over.body.message).toMatch(/Only 7 books of Exercise books \(80 pages\) in stock, not 8/);
    expect((await InventoryItem.findById(i.id)).quantity).toBe(7);
  });

  it("two people can't take the last of it between them", async () => {
    const i = (await item({ quantity: 5 })).body.data.item;
    const rs = await Promise.all([1, 2, 3].map(() => post(ctx.keeper, `/items/${i.id}/issue`, { quantity: 3, to: "Someone" })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await InventoryItem.findById(i.id)).quantity).toBe(2);
  });

  it("takes returns and stocktake corrections, the latter with a reason, never below zero", async () => {
    const i = (await item({ quantity: 10 })).body.data.item;
    expect((await post(ctx.keeper, `/items/${i.id}/return`, { quantity: 2, from: "Year 7" })).body.data.balanceAfter).toBe(12);
    expect((await post(ctx.keeper, `/items/${i.id}/adjust`, { delta: -3, reason: "" })).status).toBe(400);
    expect((await post(ctx.keeper, `/items/${i.id}/adjust`, { delta: 0, reason: "Nothing" })).status).toBe(400);
    expect((await post(ctx.keeper, `/items/${i.id}/adjust`, { delta: -3, reason: "Water damage" })).body.data.balanceAfter).toBe(9);
    expect((await post(ctx.keeper, `/items/${i.id}/adjust`, { delta: -50, reason: "Miscount" })).status).toBe(409);
    expect((await post(ctx.keeper, "/items/64b000000000000000000000/issue", { quantity: 1, to: "x" })).status).toBe(404);
  });

  it("every count can be traced: balances follow movements, which can be listed and filtered", async () => {
    const i = (await item({ quantity: 10 })).body.data.item;
    await post(ctx.keeper, `/items/${i.id}/issue`, { quantity: 4, to: "Art room" });
    await post(ctx.keeper, `/items/${i.id}/receive`, { quantity: 20 });
    const all = (await get(ctx.keeper, "/movements")).body.data.items;
    expect(all.map((m) => [m.type, m.delta, m.balanceAfter])).toEqual([["received", 20, 26], ["issued", -4, 6], ["received", 10, 10]]);
    expect((await get(ctx.keeper, "/movements?type=issued")).body.data.items).toHaveLength(1);
    expect((await get(ctx.keeper, `/movements?item=${i.id}`)).body.data.items).toHaveLength(3);
  });
});

describe("assets", () => {
  it("get a tag and a history, and can be searched and filtered", async () => {
    const a = (await asset()).body.data.asset;
    expect(a).toMatchObject({ tag: "AST-0001", status: "in_store", condition: "new", location: "Staff room" });
    expect(a.history[0].kind).toBe("created");
    await asset({ name: "Projector", category: "IT", serialNumber: "SN-2" });
    expect((await get(ctx.keeper, "/assets?q=projector")).body.data.items).toHaveLength(1);
    expect((await get(ctx.keeper, "/assets?q=SN-1001")).body.data.items[0].name).toBe("Dell Latitude laptop");
    expect((await get(ctx.keeper, "/assets?status=in_use")).body.data.items).toHaveLength(0);
    expect((await asset({ name: "" })).status).toBe(400);
    expect((await asset({ condition: "shiny" })).status).toBe(400);
  });

  it("can be given to a staff member, taken back, and moved, with each step on record", async () => {
    const a = (await asset()).body.data.asset;
    const give = await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: String(ctx.teacher.user._id), location: "Room 7" });
    expect(give.body.data.asset).toMatchObject({ status: "in_use", assignedTo: { name: "Ade Teacher" }, location: "Room 7" });
    expect((await get(ctx.keeper, `/assets?assignedTo=${ctx.teacher.user._id}`)).body.data.items).toHaveLength(1);
    const back = await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: null, location: "Main store" });
    expect(back.body.data.asset).toMatchObject({ status: "in_store", assignedTo: null, location: "Main store" });
    await patch(ctx.keeper, `/assets/${a.id}`, { location: "Library" });
    const detail = (await get(ctx.keeper, `/assets/${a.id}`)).body.data.asset;
    expect(detail.history.map((h) => h.kind)).toEqual(["moved", "assigned", "assigned", "created"]);
    expect(detail.history[1].note).toBe("Returned to the store");
  });

  it("can only go to current staff, never to parents or inactive accounts", async () => {
    const a = (await asset()).body.data.asset;
    expect((await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: String(ctx.parent.user._id) })).status).toBe(400);
    ctx.teacher2.user.isActive = false;
    await ctx.teacher2.user.save();
    expect((await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: String(ctx.teacher2.user._id) })).status).toBe(400);
  });

  it("repair, loss and disposal change its status and release it; lost or disposed things can't be handed out", async () => {
    const a = (await asset()).body.data.asset;
    await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: String(ctx.teacher.user._id) });
    const rep = await post(ctx.keeper, `/assets/${a.id}/status`, { status: "under_repair", note: "Cracked screen" });
    expect(rep.body.data.asset).toMatchObject({ status: "under_repair", assignedTo: null });
    expect((await post(ctx.keeper, `/assets/${a.id}/status`, { status: "under_repair", note: "Again" })).status).toBe(400);
    expect((await post(ctx.keeper, `/assets/${a.id}/status`, { status: "lost", note: "" })).status).toBe(400);
    await post(ctx.keeper, `/assets/${a.id}/status`, { status: "disposed", note: "Beyond repair" });
    expect((await post(ctx.keeper, `/assets/${a.id}/assign`, { userId: String(ctx.teacher.user._id) })).status).toBe(409);
    expect((await post(ctx.keeper, `/assets/${a.id}/status`, { status: "in_store", note: "Found it" })).status).toBe(409);
  });

  it("records maintenance with its cost", async () => {
    const a = (await asset()).body.data.asset;
    const res = await post(ctx.keeper, `/assets/${a.id}/maintenance`, { note: "Replaced battery", cost: 25000 });
    expect(res.body.data.asset.history[0]).toMatchObject({ kind: "maintenance", note: "Replaced battery", cost: 25000 });
    expect((await post(ctx.keeper, `/assets/${a.id}/maintenance`, { note: "" })).status).toBe(400);
  });

  it("exports the register as a safe spreadsheet", async () => {
    await asset({ name: "+SUM(1)" });
    expect((await get(ctx.keeper, "/assets.csv")).text).toContain("'+SUM(1)");
  });
});

describe("suppliers", () => {
  it("are listed, can't be duplicated, and can be retired", async () => {
    const s = (await post(ctx.keeper, "/suppliers", { name: "Lagos Stationers", email: "orders@ls.ng" })).body.data.supplier;
    expect((await post(ctx.keeper, "/suppliers", { name: "Lagos Stationers" })).status).toBe(409);
    expect((await post(ctx.keeper, "/suppliers", { name: "Bad", email: "nope" })).status).toBe(400);
    expect((await patch(ctx.keeper, `/suppliers/${s.id}`, { active: false })).body.data.supplier.active).toBe(false);
    expect((await get(ctx.keeper, "/suppliers")).body.data.suppliers).toHaveLength(1);
  });
});

describe("supply requests", () => {
  it("teachers see what's available without exact quantities", async () => {
    await item({ name: "Plenty", quantity: 100, reorderLevel: 10 });
    await item({ name: "Running low", quantity: 4, reorderLevel: 10 });
    await item({ name: "Gone", quantity: 0, reorderLevel: 10 });
    const off = (await item({ name: "Withdrawn", quantity: 5 })).body.data.item;
    await patch(ctx.keeper, `/items/${off.id}`, { active: false });
    const res = (await get(ctx.teacher, "/catalogue")).body.data.items;
    expect(res.map((i) => [i.name, i.availability])).toEqual([["Gone", "out"], ["Plenty", "in_stock"], ["Running low", "low"]]);
    expect(JSON.stringify(res)).not.toMatch(/quantity|"100"/);
  });

  it("a request tells the storekeeper, and the storekeeper issues it: stock drops and the teacher is told", async () => {
    const books = (await item({ quantity: 50 })).body.data.item;
    const chalk = (await item({ name: "Chalk", unit: "boxes", quantity: 10 })).body.data.item;
    const made = await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 30 }, { itemId: chalk.id, quantity: 2 }], purpose: "Year 7 term start" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const [n] = await note(ctx.keeper);
    expect(n.title).toBe("Supply request from Ade Teacher");
    expect(n.body).toMatch(/30 books Exercise books \(80 pages\), 2 boxes Chalk \(Year 7 term start\)\./);
    expect(await note(ctx.admin)).toHaveLength(0); // a storekeeper exists, so admins aren't pinged

    const done = await post(ctx.keeper, `/requisitions/${made.body.data.requisition.id}/decision`, { decision: "issue" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.data.requisition).toMatchObject({ status: "issued", decidedBy: "Segun Store" });
    expect((await InventoryItem.findById(books.id)).quantity).toBe(20);
    expect((await InventoryItem.findById(chalk.id)).quantity).toBe(8);
    expect((await StockMovement.findOne({ item: books.id, type: "issued" })).to).toBe("Ade Teacher");
    const told = (await note(ctx.teacher)).at(-1);
    expect(told.title).toBe("Your supply request is ready");
    expect(told.body).toMatch(/30 books Exercise books.*Collect from the stores\./);
  });

  it("falls back to the administrators when there's no storekeeper", async () => {
    const books = (await item()).body.data.item;
    await ctx.keeper.user.updateOne({ isActive: false });
    await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 1 }] });
    expect(await note(ctx.admin)).toHaveLength(1);
  });

  it("can be filled in part, but never beyond what was asked or what's in stock, and nothing changes if it can't be done", async () => {
    const books = (await item({ quantity: 50 })).body.data.item;
    const chalk = (await item({ name: "Chalk", unit: "boxes", quantity: 1 })).body.data.item;
    const r = (await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 30 }, { itemId: chalk.id, quantity: 5 }] })).body.data.requisition;
    const id = r.id;
    expect((await post(ctx.keeper, `/requisitions/${id}/decision`, { decision: "issue", quantities: { [books.id]: 31 } })).status).toBe(400);
    const short = await post(ctx.keeper, `/requisitions/${id}/decision`, { decision: "issue" });
    expect(short.status).toBe(409); // chalk: only 1, not 5
    expect((await InventoryItem.findById(books.id)).quantity).toBe(50);
    expect((await Requisition.findById(id)).status).toBe("pending");
    const part = await post(ctx.keeper, `/requisitions/${id}/decision`, { decision: "issue", quantities: { [books.id]: 20, [chalk.id]: 1 }, note: "More chalk next week" });
    expect(part.status).toBe(200);
    expect(part.body.data.requisition.items.map((l) => [l.name, l.quantity, l.issued])).toEqual([["Exercise books (80 pages)", 30, 20], ["Chalk", 5, 1]]);
    const told = (await note(ctx.teacher)).at(-1);
    expect(told.title).toBe("Your supply request was partly filled");
    expect(told.body).toMatch(/Not available in full: Exercise books \(80 pages\), Chalk\. More chalk next week/);
  });

  it("two decisions at once fill a request only once", async () => {
    const books = (await item({ quantity: 50 })).body.data.item;
    const r = (await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 10 }] })).body.data.requisition;
    const rs = await Promise.all([post(ctx.keeper, `/requisitions/${r.id}/decision`, { decision: "issue" }), post(ctx.admin, `/requisitions/${r.id}/decision`, { decision: "issue" })]);
    expect(rs.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await InventoryItem.findById(books.id)).quantity).toBe(40);
  });

  it("can be declined with a reason, or withdrawn by the requester while pending", async () => {
    const books = (await item()).body.data.item;
    const a = (await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 5 }] })).body.data.requisition;
    expect((await post(ctx.keeper, `/requisitions/${a.id}/decision`, { decision: "reject" })).status).toBe(400);
    expect((await post(ctx.keeper, `/requisitions/${a.id}/decision`, { decision: "reject", note: "Budget frozen this month" })).status).toBe(200);
    expect((await note(ctx.teacher)).at(-1)).toMatchObject({ title: "Your supply request was declined", body: "Budget frozen this month" });
    expect((await post(ctx.keeper, `/requisitions/${a.id}/decision`, { decision: "issue" })).status).toBe(409);

    const b = (await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 5 }] })).body.data.requisition;
    expect((await post(ctx.teacher2, `/requisitions/${b.id}/cancel`)).status).toBe(404);
    expect((await post(ctx.teacher, `/requisitions/${b.id}/cancel`)).status).toBe(200);
    expect((await post(ctx.teacher, `/requisitions/${a.id}/cancel`)).status).toBe(404); // already decided
  });

  it("validates what's asked for", async () => {
    const books = (await item()).body.data.item;
    expect((await post(ctx.teacher, "/requisitions", { items: [] })).status).toBe(400);
    expect((await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 0 }] })).status).toBe(400);
    expect((await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 1 }, { itemId: books.id, quantity: 2 }] })).status).toBe(400);
    expect((await post(ctx.teacher, "/requisitions", { items: [{ itemId: "64b000000000000000000000", quantity: 1 }] })).status).toBe(400);
    await patch(ctx.keeper, `/items/${books.id}`, { active: false });
    expect((await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 1 }] })).status).toBe(400);
  });

  it("staff see only their own requests; the stores see everyone's; only the stores decide", async () => {
    const books = (await item()).body.data.item;
    await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 1 }] });
    await post(ctx.teacher2, "/requisitions", { items: [{ itemId: books.id, quantity: 2 }] });
    expect((await get(ctx.teacher, "/requisitions")).body.data.items).toHaveLength(1);
    expect((await get(ctx.teacher, "/requisitions?scope=all")).status).toBe(403);
    const all = (await get(ctx.keeper, "/requisitions?scope=all&status=pending")).body.data.items;
    expect(all.map((r) => r.requester).sort()).toEqual(["Ade Teacher", "Bisi Teacher"]);
    expect((await post(ctx.teacher, `/requisitions/${all[0].id}/decision`, { decision: "issue" })).status).toBe(403);
  });
});

describe("overview and reminders", () => {
  it("summarises value, low stock, assets, expiring warranties and waiting requests", async () => {
    const books = (await item({ quantity: 10, reorderLevel: 20, unitCost: 100 })).body.data.item;
    await item({ name: "Chalk", quantity: 5, unitCost: 200, reorderLevel: 0 });
    await asset({ warrantyExpiry: ymd(20) });
    const lost = (await asset({ name: "Old chair" })).body.data.asset;
    await post(ctx.keeper, `/assets/${lost.id}/status`, { status: "lost", note: "Missing" });
    await post(ctx.teacher, "/requisitions", { items: [{ itemId: books.id, quantity: 1 }] });
    const o = (await get(ctx.keeper, "/overview")).body.data;
    expect(o).toMatchObject({ items: 2, stockValue: 2000, pendingRequests: 1 });
    expect(o.lowStock.map((i) => i.name)).toEqual(["Exercise books (80 pages)"]);
    expect(o.assets).toMatchObject({ total: 1, byStatus: { in_store: 1 }, value: 450000 });
    expect(o.warrantyExpiring[0]).toMatchObject({ tag: "AST-0001", daysLeft: 20 });
    expect(o.recent.length).toBeGreaterThan(0);
  });

  it("reminds the stores weekly about low stock, and 30, 7 and 0 days before a warranty ends", async () => {
    await item({ quantity: 2, reorderLevel: 5 });
    const a = (await asset({ warrantyExpiry: ymd(30) })).body.data.asset;
    await runInventoryReminders();
    await runInventoryReminders();
    expect((await note(ctx.keeper)).map((n) => n.title).sort()).toEqual(["Low stock: Exercise books (80 pages)", "Warranty ends in 30 days: Dell Latitude laptop"]);
    expect(await note(ctx.admin)).toHaveLength(2);
    expect(await note(ctx.teacher)).toHaveLength(0);
    await Asset.updateOne({ _id: a.id }, { warrantyExpiry: days(29) });
    await runInventoryReminders();
    expect(await note(ctx.keeper)).toHaveLength(2);
    await Asset.updateOne({ _id: a.id }, { warrantyExpiry: days(7) });
    await runInventoryReminders();
    expect((await note(ctx.keeper)).map((n) => n.title)).toContain("Warranty ends in 7 days: Dell Latitude laptop");
    await Asset.updateOne({ _id: a.id }, { status: "disposed" });
    await Asset.updateOne({ _id: a.id }, { warrantyExpiry: days(0) });
    await runInventoryReminders();
    expect((await note(ctx.keeper)).map((n) => n.title)).not.toContain("Warranty ends today: Dell Latitude laptop");
  });
});
