import Asset from "../models/Asset.js";
import InventoryItem from "../models/InventoryItem.js";
import Requisition from "../models/Requisition.js";
import StockMovement from "../models/StockMovement.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { notifySafe } from "./notifications.js";

const DAY = 86_400_000;
const sid = (x) => String(x?._id ?? x);
const round3 = (n) => Math.round(n * 1000) / 1000;

/**
 * Change a stock count and record why, in one safe step. Taking out more than is there is refused (never negative),
 * even when two people do it at the same moment, and every change leaves a movement behind.
 */
export async function moveStock(itemId, { type, delta, reason, reference, to, unitCost, supplier, requisition }, by) {
  const change = round3(delta);
  const item = await InventoryItem.findOneAndUpdate(
    { _id: itemId, ...(change < 0 ? { quantity: { $gte: -change } } : {}) },
    { $inc: { quantity: change }, ...(unitCost > 0 && change > 0 ? { $set: { unitCost } } : {}) },
    { new: true }
  );
  if (!item) {
    const existing = await InventoryItem.findById(itemId);
    if (!existing) throw ApiError.notFound("Item not found");
    throw ApiError.conflict(`Only ${existing.quantity} ${existing.unit} of ${existing.name} in stock, not ${-change}.`);
  }
  try {
    const movement = await StockMovement.create({ item: item._id, type, delta: change, balanceAfter: item.quantity, reason, reference, to, unitCost, supplier, requisition, by: by._id });
    return { item, movement };
  } catch (err) {
    await InventoryItem.updateOne({ _id: item._id }, { $inc: { quantity: -change } }); // the record failed, so undo the count
    throw err;
  }
}

const storeTeam = () => User.find({ role: { $in: [ROLES.STOREKEEPER, ROLES.ADMIN, ROLES.SUPER_ADMIN] }, isActive: true }).distinct("_id");
const storekeepers = async (exclude) => {
  const keepers = await User.find({ role: ROLES.STOREKEEPER, isActive: true, _id: { $ne: exclude } }).distinct("_id");
  return keepers.length ? keepers : User.find({ role: { $in: [ROLES.ADMIN, ROLES.SUPER_ADMIN] }, isActive: true, _id: { $ne: exclude } }).distinct("_id");
};

export async function createRequisition(user, { items, purpose }) {
  const ids = items.map((i) => sid(i.itemId));
  if (new Set(ids).size !== ids.length) throw ApiError.badRequest("Each item can only be listed once");
  const found = await InventoryItem.find({ _id: { $in: ids }, active: true });
  if (found.length !== ids.length) throw ApiError.badRequest("One of those items isn't available to request");
  const by = new Map(found.map((i) => [sid(i), i]));
  const r = await Requisition.create({ requester: user._id, purpose, items: items.map((i) => ({ item: i.itemId, name: by.get(sid(i.itemId)).name, unit: by.get(sid(i.itemId)).unit, quantity: i.quantity })) });
  await notifySafe({
    users: await storekeepers(user._id), category: "inventory", link: "/dashboard/inventory?tab=requests",
    title: `Supply request from ${user.firstName} ${user.lastName}`, body: `${r.items.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(", ")}${purpose ? ` (${purpose})` : ""}.`, dedupeKey: `requisition:${r._id}`,
  });
  return r;
}

/** Hand out what was asked for (or less). Checked first, then applied; if anything fails part-way, what was taken is put back. */
export async function issueRequisition(requisition, quantities, by, note) {
  if (requisition.status !== "pending") throw ApiError.conflict(`This request has already been ${requisition.status}`);
  const lines = requisition.items.map((l) => ({ line: l, qty: round3(quantities?.[sid(l.item)] ?? l.quantity) }));
  for (const { line, qty } of lines) if (qty < 0 || qty > line.quantity + 0.0005) throw ApiError.badRequest(`${line.name}: you can't give out more than was asked for (${line.quantity}).`);
  for (const { line, qty } of lines) {
    if (qty === 0) continue;
    const item = await InventoryItem.findById(line.item);
    if (!item || item.quantity < qty) throw ApiError.conflict(`Only ${item?.quantity ?? 0} ${line.unit} of ${line.name} in stock, not ${qty}.`);
  }
  const claimed = await Requisition.findOneAndUpdate({ _id: requisition._id, status: "pending" }, { $set: { status: "issued", decidedBy: by._id, decidedAt: new Date(), note: note || undefined } }, { new: true });
  if (!claimed) throw ApiError.conflict("This request has just been dealt with by someone else");
  const requester = await User.findById(requisition.requester).select("firstName lastName");
  const applied = [];
  try {
    for (const { line, qty } of lines) {
      if (qty === 0) continue;
      await moveStock(line.item, { type: "issued", delta: -qty, reason: "Supply request", to: `${requester.firstName} ${requester.lastName}`, requisition: requisition._id }, by);
      applied.push({ line, qty });
    }
  } catch (err) {
    for (const a of applied) await moveStock(a.line.item, { type: "returned", delta: a.qty, reason: "Put back: the request couldn't be completed", requisition: requisition._id }, by);
    await Requisition.updateOne({ _id: requisition._id }, { $set: { status: "pending" }, $unset: { decidedBy: 1, decidedAt: 1, note: 1 } });
    throw err;
  }
  const done = await Requisition.findOneAndUpdate({ _id: requisition._id }, { $set: { items: requisition.items.map((l) => ({ item: l.item, name: l.name, unit: l.unit, quantity: l.quantity, issued: lines.find((x) => sid(x.line.item) === sid(l.item)).qty })) } }, { new: true });
  const short = done.items.filter((l) => l.issued < l.quantity);
  await notifySafe({
    users: [requisition.requester], category: "inventory", link: "/dashboard/supplies",
    title: short.length ? "Your supply request was partly filled" : "Your supply request is ready", dedupeKey: `requisition-done:${requisition._id}`,
    body: `${done.items.filter((l) => l.issued > 0).map((l) => `${l.issued} ${l.unit} ${l.name}`).join(", ") || "Nothing could be given out"}.${short.length ? ` Not available in full: ${short.map((l) => l.name).join(", ")}.` : ""}${note ? ` ${note}` : ""} Collect from the stores.`,
  });
  return done;
}

export async function rejectRequisition(requisition, by, note) {
  const done = await Requisition.findOneAndUpdate({ _id: requisition._id, status: "pending" }, { $set: { status: "rejected", decidedBy: by._id, decidedAt: new Date(), note } }, { new: true });
  if (!done) throw ApiError.conflict(`This request has already been ${requisition.status}`);
  await notifySafe({ users: [requisition.requester], category: "inventory", link: "/dashboard/supplies", title: "Your supply request was declined", body: note, dedupeKey: `requisition-done:${requisition._id}` });
  return done;
}

export async function stockOverview() {
  const [items, assets, moves] = await Promise.all([
    InventoryItem.find({ active: true }),
    Asset.find({ status: { $nin: ["disposed", "lost"] } }).select("status warrantyExpiry purchasePrice name tag"),
    StockMovement.find().sort({ at: -1 }).limit(8).populate("item", "name unit").populate("by", "firstName lastName"),
  ]);
  const today = schoolToday();
  return {
    items: items.length,
    stockValue: Math.round(items.reduce((s, i) => s + i.quantity * i.unitCost, 0) * 100) / 100,
    lowStock: items.filter((i) => i.reorderLevel > 0 && i.quantity <= i.reorderLevel).map((i) => ({ id: sid(i), name: i.name, quantity: i.quantity, unit: i.unit, reorderLevel: i.reorderLevel })),
    assets: { total: assets.length, byStatus: assets.reduce((m, a) => ({ ...m, [a.status]: (m[a.status] ?? 0) + 1 }), {}), value: assets.reduce((s, a) => s + (a.purchasePrice ?? 0), 0) },
    warrantyExpiring: assets.filter((a) => a.warrantyExpiry && a.warrantyExpiry <= new Date(today.getTime() + 60 * DAY)).map((a) => ({ id: sid(a), tag: a.tag, name: a.name, date: a.warrantyExpiry.toISOString().slice(0, 10), daysLeft: Math.round((a.warrantyExpiry - today) / DAY) })).sort((x, y) => x.daysLeft - y.daysLeft),
    pendingRequests: await Requisition.countDocuments({ status: "pending" }),
    recent: moves.map((m) => ({ id: sid(m), item: m.item?.name ?? "", unit: m.item?.unit ?? "", type: m.type, delta: m.delta, balanceAfter: m.balanceAfter, by: m.by ? `${m.by.firstName} ${m.by.lastName}` : "", at: m.at, to: m.to || "", reason: m.reason || "" })),
  };
}

/** Daily: low stock (weekly) and warranties about to run out (30, 7, 0 days). */
export async function runInventoryReminders({ now = new Date() } = {}) {
  const team = await storeTeam();
  if (!team.length) return { reminders: 0 };
  const today = schoolToday(now);
  const week = Math.floor(today.getTime() / (7 * DAY));
  let sent = 0;
  const lows = await InventoryItem.find({ active: true, reorderLevel: { $gt: 0 } });
  for (const i of lows.filter((x) => x.quantity <= x.reorderLevel)) {
    sent += (await notifySafe({ users: team, category: "inventory", link: "/dashboard/inventory?tab=stock", title: `Low stock: ${i.name}`, body: `Only ${i.quantity} ${i.unit} of ${i.name} left (reorder level ${i.reorderLevel}).`, dedupeKey: `inv-low:${i._id}:${week}` })).notified;
  }
  const assets = await Asset.find({ status: { $nin: ["disposed", "lost"] }, warrantyExpiry: { $ne: null } });
  for (const a of assets) {
    const d = Math.round((a.warrantyExpiry - today) / DAY);
    if (![30, 7, 0].includes(d)) continue;
    const when = d === 0 ? "ends today" : `ends in ${d} days`;
    sent += (await notifySafe({ users: team, category: "inventory", link: "/dashboard/inventory?tab=assets", title: `Warranty ${when}: ${a.name}`, body: `The warranty on ${a.name} (${a.tag}) ${when}. Report any faults before it does.`, dedupeKey: `inv-warranty:${a._id}:${d}` })).notified;
  }
  return { reminders: sent };
}
