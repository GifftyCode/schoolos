import { z } from "zod";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const authors = z.union([z.array(z.string().trim().min(1).max(120)), z.string().trim()]).transform((v) => (Array.isArray(v) ? v : v.split(/[;,]/).map((a) => a.trim()).filter(Boolean))).pipe(z.array(z.string().max(120)).max(10));

const bookFields = {
  title: z.string().trim().min(1, "Title is required").max(200),
  authors: authors.default([]),
  isbn: z.string().trim().max(20).optional(),
  publisher: z.string().trim().max(120).optional(),
  year: z.coerce.number().int().min(1000).max(2200).optional().or(z.literal("").transform(() => undefined)),
  category: z.string().trim().max(60).optional(),
  language: z.string().trim().max(40).optional(),
  shelf: z.string().trim().max(40).optional(),
  description: z.string().trim().max(1500).optional(),
  price: z.coerce.number().min(0).max(10_000_000).default(0),
};

export const createBookSchema = z.object({ ...bookFields, copies: z.coerce.number().int().min(0).max(100).default(1) });
export const updateBookSchema = z.object(Object.fromEntries(Object.entries(bookFields).map(([k, v]) => [k, v.optional()])));
export const addCopiesSchema = z.object({ count: z.coerce.number().int().min(1).max(100) });
export const copyStatusSchema = z.object({ status: z.enum(["available", "damaged", "lost", "withdrawn"]), note: z.string().trim().max(200).optional() });

export const issueSchema = z.object({ barcode: z.string().trim().min(1, "Scan or type the barcode"), borrowerId: objectId("borrower") });
export const returnSchema = z.object({
  outcome: z.enum(["returned", "damaged", "lost"]).default("returned"),
  note: z.string().trim().max(200).optional(),
  damageFine: z.coerce.number().min(0).max(10_000_000).default(0),
  replacementCost: z.coerce.number().min(0).max(10_000_000).optional(),
});
export const resolveFineSchema = z.object({ note: z.string().trim().max(200).optional() });
export const waiveFineSchema = z.object({ note: z.string().trim().min(3, "Say why, so there's a record").max(200) });

export const settingsSchema = z.object({
  studentLoanDays: z.number().int().min(1).max(120),
  staffLoanDays: z.number().int().min(1).max(365),
  studentMaxLoans: z.number().int().min(1).max(50),
  staffMaxLoans: z.number().int().min(1).max(100),
  maxRenewals: z.number().int().min(0).max(10),
  finePerDay: z.number().min(0).max(1_000_000),
  maxOverdueFine: z.number().min(0).max(100_000_000),
  blockAboveFine: z.number().min(0).max(100_000_000),
  dueSoonDays: z.number().int().min(0).max(14),
});
