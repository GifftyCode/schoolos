import mongoose from "mongoose";
import Asset from "../models/Asset.js";
import InventoryItem from "../models/InventoryItem.js";
import Requisition from "../models/Requisition.js";
import StockMovement from "../models/StockMovement.js";
import Supplier from "../models/Supplier.js";
import User from "../models/User.js";
import { getNextSequence } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import { createRequisition, issueRequisition, moveStock, rejectRequisition, stockOverview } from "../services/inventory.js";

const MANAGERS = [ROLES.STOREKEEPER, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const isManager = (u) => MANAGERS.includes(u.role);
const sid = (x) => String(x?._id ?? x);
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const person = (u) => (u?.firstName ? `${u.firstName} ${u.lastName}` : "");

export const overview = asyncHandler(async (req, res) => res.json({ success: true, data: await stockOverview() }));

// ── Stock items ───────────────────────────────────────────────────────────────
const itemOut = (i) => ({ id: sid(i), sku: i.sku, name: i.name, category: i.category || "", unit: i.unit, location: i.location || "", quantity: i.quantity, reorderLevel: i.reorderLevel, unitCost: i.unitCost,
  value: Math.round(i.quantity * i.unitCost * 100) / 100, low: i.reorderLevel > 0 && i.quantity <= i.reorderLevel, supplier: i.supplier?.name ? { id: sid(i.supplier), name: i.supplier.name } : i.supplier ? { id: sid(i.supplier), name: "" } : null, notes: i.notes || "", active: i.active });

function itemFilter(req) {
  const f = {};
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  if (q) { const re = new RegExp(escapeRe(q), "i"); f.$or = [{ name: re }, { sku: re }, { category: re }, { location: re }]; }
  if (req.query.category) f.category = String(req.query.category);
  if (req.query.active !== "all") f.active = req.query.active !== "false";
  if (req.query.low === "true") f.$expr = { $and: [{ $gt: ["$reorderLevel", 0] }, { $lte: ["$quantity", "$reorderLevel"] }] };
  return f;
}

export const listItems = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = itemFilter(req);
  const [rows, total, categories] = await Promise.all([InventoryItem.find(filter).sort({ name: 1 }).skip(skip).limit(limit).populate("supplier", "name"), InventoryItem.countDocuments(filter), InventoryItem.distinct("category")]);
  res.json({ success: true, data: { ...paginatedResponse({ items: rows.map(itemOut), total, page, limit }), categories: categories.filter(Boolean).sort() } });
});

export const getItem = asyncHandler(async (req, res) => {
  const item = await InventoryItem.findById(oid(req.params.id, "Item")).populate("supplier", "name");
  if (!item) throw ApiError.notFound("Item not found");
  const moves = await StockMovement.find({ item: item._id }).sort({ at: -1 }).limit(40).populate("by", "firstName lastName").populate("supplier", "name");
  res.json({ success: true, data: { item: itemOut(item), movements: moves.map((m) => ({ id: sid(m), type: m.type, delta: m.delta, balanceAfter: m.balanceAfter, reason: m.reason || "", reference: m.reference || "", to: m.to || "", unitCost: m.unitCost ?? null, supplier: m.supplier?.name ?? "", by: person(m.by), at: m.at })) } });
});

async function checkSupplier(id) { if (id && !(await Supplier.exists({ _id: id }))) throw ApiError.badRequest("That supplier doesn't exist"); }

export const createItem = asyncHandler(async (req, res) => {
  const { quantity, ...fields } = req.body;
  await checkSupplier(fields.supplier);
  const sku = `INV-${String(await getNextSequence("invitem")).padStart(4, "0")}`;
  const item = await InventoryItem.create({ ...fields, sku, quantity: 0 });
  if (quantity > 0) await moveStock(item._id, { type: "received", delta: quantity, reason: "Opening stock", unitCost: fields.unitCost || undefined }, req.user);
  res.status(201).json({ success: true, message: "Item added", data: { item: itemOut(await InventoryItem.findById(item._id).populate("supplier", "name")) } });
});

export const updateItem = asyncHandler(async (req, res) => {
  await checkSupplier(req.body.supplier);
  const item = await InventoryItem.findByIdAndUpdate(oid(req.params.id, "Item"), { $set: req.body }, { new: true }).populate("supplier", "name");
  if (!item) throw ApiError.notFound("Item not found");
  res.json({ success: true, message: "Saved", data: { item: itemOut(item) } });
});

const moveResponse = (message) => (req, res, { item, movement }) => res.json({ success: true, message, data: { item: itemOut(item), balanceAfter: movement.balanceAfter } });

export const receive = asyncHandler(async (req, res) => {
  await checkSupplier(req.body.supplierId);
  moveResponse("Stock received")(req, res, await moveStock(oid(req.params.id, "Item"), { type: "received", delta: req.body.quantity, reason: "Received", reference: req.body.reference, unitCost: req.body.unitCost, supplier: req.body.supplierId }, req.user));
});
export const issue = asyncHandler(async (req, res) => moveResponse("Stock issued")(req, res, await moveStock(oid(req.params.id, "Item"), { type: "issued", delta: -req.body.quantity, reason: req.body.reason, to: req.body.to }, req.user)));
export const giveBack = asyncHandler(async (req, res) => moveResponse("Stock returned")(req, res, await moveStock(oid(req.params.id, "Item"), { type: "returned", delta: req.body.quantity, reason: req.body.reason || "Returned", to: req.body.from }, req.user)));
export const adjust = asyncHandler(async (req, res) => moveResponse("Stock updated")(req, res, await moveStock(oid(req.params.id, "Item"), { type: "adjusted", delta: req.body.delta, reason: req.body.reason }, req.user)));

export const listMovements = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...(req.query.item ? { item: oid(req.query.item, "Item") } : {}), ...(["received", "issued", "returned", "adjusted"].includes(req.query.type) ? { type: req.query.type } : {}) };
  const [rows, total] = await Promise.all([StockMovement.find(filter).sort({ at: -1 }).skip(skip).limit(limit).populate("item", "name unit sku").populate("by", "firstName lastName"), StockMovement.countDocuments(filter)]);
  res.json({ success: true, data: paginatedResponse({ items: rows.map((m) => ({ id: sid(m), item: m.item?.name ?? "", sku: m.item?.sku ?? "", unit: m.item?.unit ?? "", type: m.type, delta: m.delta, balanceAfter: m.balanceAfter, reason: m.reason || "", to: m.to || "", reference: m.reference || "", by: person(m.by), at: m.at })), total, page, limit }) });
});

// ── CSV (spreadsheet-safe) ────────────────────────────────────────────────────
const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const sendCsv = (res, name, rows) => { res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" }); res.send(`\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`); };

export const itemsCsv = asyncHandler(async (req, res) => {
  const items = await InventoryItem.find({ active: true }).sort({ name: 1 }).populate("supplier", "name");
  sendCsv(res, "Stock-list", [["SKU", "Item", "Category", "Unit", "Location", "Quantity", "Reorder level", "Unit cost", "Value", "Supplier"], ...items.map((i) => [i.sku, i.name, i.category, i.unit, i.location, i.quantity, i.reorderLevel, i.unitCost, (i.quantity * i.unitCost).toFixed(2), i.supplier?.name ?? ""])]);
});

// ── Assets ────────────────────────────────────────────────────────────────────
const assetOut = (a, withHistory = false) => ({
  id: sid(a), tag: a.tag, name: a.name, category: a.category || "", serialNumber: a.serialNumber || "", status: a.status, condition: a.condition, location: a.location || "",
  assignedTo: a.assignedTo?.firstName ? { id: sid(a.assignedTo), name: person(a.assignedTo) } : null, purchaseDate: iso(a.purchaseDate), purchasePrice: a.purchasePrice ?? 0,
  supplier: a.supplier?.name ? { id: sid(a.supplier), name: a.supplier.name } : null, warrantyExpiry: iso(a.warrantyExpiry), notes: a.notes || "",
  ...(withHistory ? { history: a.history.map((h) => ({ kind: h.kind, note: h.note || "", cost: h.cost ?? null, at: h.at })).reverse() } : {}),
});
const populateAsset = (q) => q.populate("assignedTo", "firstName lastName").populate("supplier", "name");
const event = (kind, note, by, cost) => ({ $push: { history: { $each: [{ kind, note, cost, by: by._id, at: new Date() }], $slice: -100 } } });

export const listAssets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const f = {};
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  if (q) { const re = new RegExp(escapeRe(q), "i"); f.$or = [{ name: re }, { tag: re }, { serialNumber: re }, { location: re }]; }
  if (req.query.status) f.status = String(req.query.status);
  if (req.query.category) f.category = String(req.query.category);
  if (req.query.assignedTo) f.assignedTo = oid(req.query.assignedTo, "Person");
  const [rows, total, categories] = await Promise.all([populateAsset(Asset.find(f).sort({ tag: 1 }).skip(skip).limit(limit)), Asset.countDocuments(f), Asset.distinct("category")]);
  res.json({ success: true, data: { ...paginatedResponse({ items: rows.map((a) => assetOut(a)), total, page, limit }), categories: categories.filter(Boolean).sort() } });
});

export const getAsset = asyncHandler(async (req, res) => {
  const a = await populateAsset(Asset.findById(oid(req.params.id, "Asset")));
  if (!a) throw ApiError.notFound("Asset not found");
  res.json({ success: true, data: { asset: assetOut(a, true) } });
});

export const createAsset = asyncHandler(async (req, res) => {
  await checkSupplier(req.body.supplier);
  const tag = `AST-${String(await getNextSequence("asset")).padStart(4, "0")}`;
  const a = await Asset.create({ ...req.body, tag, history: [{ kind: "created", note: "Added to the register", by: req.user._id }] });
  res.status(201).json({ success: true, message: "Asset added", data: { asset: assetOut(await populateAsset(Asset.findById(a._id)), true) } });
});

export const updateAsset = asyncHandler(async (req, res) => {
  await checkSupplier(req.body.supplier);
  const before = await Asset.findById(oid(req.params.id, "Asset"));
  if (!before) throw ApiError.notFound("Asset not found");
  const moved = req.body.location !== undefined && req.body.location !== (before.location ?? "");
  const a = await populateAsset(Asset.findByIdAndUpdate(before._id, { $set: req.body, ...(moved ? event("moved", `Moved to ${req.body.location || "no fixed place"}`, req.user) : {}) }, { new: true }));
  res.json({ success: true, message: "Saved", data: { asset: assetOut(a, true) } });
});

export const assign = asyncHandler(async (req, res) => {
  const a = await Asset.findById(oid(req.params.id, "Asset"));
  if (!a) throw ApiError.notFound("Asset not found");
  if (["lost", "disposed"].includes(a.status)) throw ApiError.conflict(`This asset is ${a.status} and can't be given to anyone`);
  const { userId, location } = req.body;
  let note, set;
  if (userId) {
    const u = await User.findOne({ _id: userId, isActive: true, role: { $in: STAFF_ROLES } });
    if (!u) throw ApiError.badRequest("That person isn't a current staff member");
    set = { assignedTo: u._id, status: "in_use", ...(location !== undefined ? { location } : {}) };
    note = `Given to ${person(u)}`;
  } else {
    set = { assignedTo: null, status: "in_store", ...(location !== undefined ? { location } : {}) };
    note = a.assignedTo ? "Returned to the store" : "Placed in store";
  }
  const done = await populateAsset(Asset.findByIdAndUpdate(a._id, { $set: set, ...event("assigned", note, req.user) }, { new: true }));
  res.json({ success: true, message: note, data: { asset: assetOut(done, true) } });
});

export const setStatus = asyncHandler(async (req, res) => {
  const a = await Asset.findById(oid(req.params.id, "Asset"));
  if (!a) throw ApiError.notFound("Asset not found");
  const { status, note } = req.body;
  if (a.status === status) throw ApiError.badRequest("It's already marked that way");
  if (a.status === "disposed") throw ApiError.conflict("A disposed asset can't be brought back. Add it as a new asset if it returns.");
  const set = { status, ...(["lost", "disposed", "under_repair", "in_store"].includes(status) ? { assignedTo: null } : {}) };
  const done = await populateAsset(Asset.findByIdAndUpdate(a._id, { $set: set, ...event("status", `${status.replace("_", " ")}: ${note}`, req.user) }, { new: true }));
  res.json({ success: true, message: "Updated", data: { asset: assetOut(done, true) } });
});

export const maintenance = asyncHandler(async (req, res) => {
  const a = await populateAsset(Asset.findByIdAndUpdate(oid(req.params.id, "Asset"), event("maintenance", req.body.note, req.user, req.body.cost), { new: true }));
  if (!a) throw ApiError.notFound("Asset not found");
  res.json({ success: true, message: "Recorded", data: { asset: assetOut(a, true) } });
});

export const assetsCsv = asyncHandler(async (req, res) => {
  const assets = await populateAsset(Asset.find().sort({ tag: 1 }));
  sendCsv(res, "Asset-register", [["Tag", "Name", "Category", "Serial", "Status", "Condition", "Location", "Assigned to", "Purchase date", "Price", "Warranty ends", "Supplier"], ...assets.map((a) => [a.tag, a.name, a.category, a.serialNumber, a.status, a.condition, a.location, person(a.assignedTo), iso(a.purchaseDate), a.purchasePrice, iso(a.warrantyExpiry), a.supplier?.name ?? ""])]);
});

// ── Suppliers ─────────────────────────────────────────────────────────────────
const supplierOut = (s) => ({ id: sid(s), name: s.name, contactName: s.contactName || "", phone: s.phone || "", email: s.email || "", address: s.address || "", notes: s.notes || "", active: s.active });
export const listSuppliers = asyncHandler(async (req, res) => res.json({ success: true, data: { suppliers: (await Supplier.find().sort({ name: 1 })).map(supplierOut) } }));
export const createSupplier = asyncHandler(async (req, res) => {
  try { res.status(201).json({ success: true, message: "Supplier added", data: { supplier: supplierOut(await Supplier.create(req.body)) } }); }
  catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a supplier with that name") : e; }
});
export const updateSupplier = asyncHandler(async (req, res) => {
  try {
    const s = await Supplier.findByIdAndUpdate(oid(req.params.id, "Supplier"), { $set: req.body }, { new: true });
    if (!s) throw ApiError.notFound("Supplier not found");
    res.json({ success: true, message: "Saved", data: { supplier: supplierOut(s) } });
  } catch (e) { throw e.code === 11000 ? ApiError.conflict("There's already a supplier with that name") : e; }
});

// ── Requisitions ──────────────────────────────────────────────────────────────
// GET /api/inventory/catalogue — what any staff member can ask for (availability, not exact counts)
export const catalogue = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  const filter = { active: true, ...(q ? { $or: [{ name: new RegExp(escapeRe(q), "i") }, { category: new RegExp(escapeRe(q), "i") }] } : {}) };
  const items = await InventoryItem.find(filter).sort({ name: 1 }).limit(100);
  res.json({ success: true, data: { items: items.map((i) => ({ id: sid(i), name: i.name, category: i.category || "", unit: i.unit, availability: i.quantity <= 0 ? "out" : i.reorderLevel > 0 && i.quantity <= i.reorderLevel ? "low" : "in_stock" })) } });
});

const reqOut = (r) => ({ id: sid(r), requester: person(r.requester) || undefined, purpose: r.purpose || "", status: r.status, note: r.note || "", createdAt: r.createdAt, decidedAt: r.decidedAt || null, decidedBy: person(r.decidedBy) || null,
  items: r.items.map((l) => ({ itemId: sid(l.item), name: l.name, unit: l.unit, quantity: l.quantity, issued: l.issued })) });

export const requestSupplies = asyncHandler(async (req, res) => {
  const r = await createRequisition(req.user, req.body);
  res.status(201).json({ success: true, message: "Request sent to the stores", data: { requisition: reqOut(r) } });
});

export const listRequisitions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const all = req.query.scope === "all";
  if (all && !isManager(req.user)) throw ApiError.forbidden();
  const filter = { ...(all ? {} : { requester: req.user._id }), ...(["pending", "issued", "rejected", "cancelled"].includes(req.query.status) ? { status: req.query.status } : {}) };
  const [rows, total] = await Promise.all([Requisition.find(filter).sort(req.query.status === "pending" ? { createdAt: 1 } : { createdAt: -1 }).skip(skip).limit(limit).populate("requester", "firstName lastName").populate("decidedBy", "firstName lastName"), Requisition.countDocuments(filter)]);
  res.json({ success: true, data: paginatedResponse({ items: rows.map(reqOut), total, page, limit }) });
});

export const cancelRequisition = asyncHandler(async (req, res) => {
  const r = await Requisition.findOneAndUpdate({ _id: oid(req.params.id, "Request"), requester: req.user._id, status: "pending" }, { $set: { status: "cancelled", decidedAt: new Date() } }, { new: true });
  if (!r) throw ApiError.notFound("There's no pending request of yours to cancel");
  res.json({ success: true, message: "Request cancelled" });
});

export const decide = asyncHandler(async (req, res) => {
  const r = await Requisition.findById(oid(req.params.id, "Request"));
  if (!r) throw ApiError.notFound("Request not found");
  const done = req.body.decision === "issue" ? await issueRequisition(r, req.body.quantities, req.user, req.body.note) : await rejectRequisition(r, req.user, req.body.note);
  res.json({ success: true, message: req.body.decision === "issue" ? "Issued" : "Declined", data: { requisition: reqOut(await Requisition.findById(done._id).populate("requester", "firstName lastName").populate("decidedBy", "firstName lastName")) } });
});

// GET /api/inventory/people?q= — staff to give an asset to
export const people = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { people: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const found = await User.find({ isActive: true, role: { $in: STAFF_ROLES }, $or: [{ firstName: re }, { lastName: re }] }).limit(10).select("firstName lastName role");
  res.json({ success: true, data: { people: found.map((u) => ({ id: sid(u), name: person(u), role: u.role })) } });
});
