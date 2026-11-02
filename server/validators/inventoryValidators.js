import { z } from "zod";
import { ASSET_STATUSES, CONDITIONS } from "../models/Asset.js";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const qty = z.coerce.number().positive("Enter a quantity above zero").max(10_000_000);
const money = z.coerce.number().min(0).max(1_000_000_000);
const optionalDate = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01"), z.literal(""), z.null()]).transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)).optional();
const text = (n) => z.string().trim().max(n).optional();

const itemFields = {
  name: z.string().trim().min(1, "Name the item").max(120), category: text(60), unit: z.string().trim().min(1).max(20), location: text(80),
  reorderLevel: z.coerce.number().min(0).max(10_000_000), unitCost: money, supplier: objectId("supplier").nullable(), notes: text(300), active: z.boolean(),
};
export const createItemSchema = z.object({ ...itemFields, unit: itemFields.unit.default("pieces"), reorderLevel: itemFields.reorderLevel.default(0), unitCost: itemFields.unitCost.default(0), supplier: itemFields.supplier.default(null), active: itemFields.active.default(true), quantity: z.coerce.number().min(0).max(10_000_000).default(0) });
export const updateItemSchema = z.object(Object.fromEntries(Object.entries(itemFields).map(([k, v]) => [k, v.optional()])));
export const receiveSchema = z.object({ quantity: qty, unitCost: money.optional(), supplierId: objectId("supplier").optional(), reference: text(60) });
export const issueSchema = z.object({ quantity: qty, to: z.string().trim().min(1, "Who is it going to?").max(100), reason: text(160) });
export const returnSchema = z.object({ quantity: qty, from: text(100), reason: text(160) });
export const adjustSchema = z.object({
  delta: z.coerce.number().refine((n) => n !== 0, "Enter how many were added or removed").refine((n) => Math.abs(n) <= 10_000_000),
  reason: z.string().trim().min(3, "Say why, so the count can be explained").max(160),
});

const assetFields = {
  name: z.string().trim().min(1, "Name the asset").max(120), category: text(60), serialNumber: text(60), condition: z.enum(CONDITIONS), location: text(80),
  purchaseDate: optionalDate, purchasePrice: money, supplier: objectId("supplier").nullable(), warrantyExpiry: optionalDate, notes: text(300),
};
export const createAssetSchema = z.object({ ...assetFields, condition: assetFields.condition.default("new"), purchasePrice: assetFields.purchasePrice.default(0), supplier: assetFields.supplier.default(null) });
export const updateAssetSchema = z.object(Object.fromEntries(Object.entries(assetFields).map(([k, v]) => [k, v.optional()])));
export const assignSchema = z.object({ userId: objectId("person").nullable().optional(), location: text(80) });
export const statusSchema = z.object({ status: z.enum(ASSET_STATUSES), note: z.string().trim().min(3, "Say why").max(200) });
export const maintenanceSchema = z.object({ note: z.string().trim().min(3, "What was done?").max(200), cost: money.optional() });

export const supplierSchema = z.object({ name: z.string().trim().min(1, "Name the supplier").max(100), contactName: text(100), phone: text(30), email: z.union([z.string().trim().email("Enter a valid email"), z.literal("")]).optional(), address: text(200), notes: text(300), active: z.boolean().default(true) });
export const updateSupplierSchema = supplierSchema.partial();

export const requisitionSchema = z.object({
  items: z.array(z.object({ itemId: objectId("item"), quantity: qty })).min(1, "Ask for at least one item").max(30),
  purpose: text(200),
});
export const decisionSchema = z.object({
  decision: z.enum(["issue", "reject"]),
  quantities: z.record(z.string(), z.coerce.number().min(0)).optional(),
  note: z.string().trim().max(200).optional(),
}).superRefine((v, ctx) => { if (v.decision === "reject" && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Tell them why" }); });
