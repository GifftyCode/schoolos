import { z } from "zod";
import { accountNumberHint, isValidAccountNumber } from "../utils/bankAccount.js";

const money = z.coerce.number().min(0).max(1_000_000_000);
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-11");

export const createRunSchema = z.object({ period });

export const compensationSchema = z.object({
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-01"),
  basic: z.coerce.number().positive("Basic salary is required").max(1_000_000_000),
  housing: money.default(0),
  transport: money.default(0),
  allowances: z.array(z.object({ name: z.string().trim().min(1, "Name the allowance").max(60), amount: z.coerce.number().positive().max(1_000_000_000) })).max(15).default([]),
  annualRent: money.default(0),
  note: z.string().trim().max(200).optional(),
});

export const profileSchema = z.object({
  bankName: z.string().trim().max(80).optional(),
  accountNumber: z.string().trim().refine((v) => v === "" || isValidAccountNumber(v), { message: accountNumberHint() }).optional(),
  accountName: z.string().trim().max(120).optional(),
  pfa: z.string().trim().max(80).optional(),
  rsaPin: z.string().trim().max(20).optional(),
  tin: z.string().trim().max(20).optional(),
  nhf: z.boolean().optional(),
});

export const adjustmentsSchema = z.object({
  adjustments: z.array(z.object({
    label: z.string().trim().min(1, "Say what it's for").max(80),
    amount: z.coerce.number().refine((n) => n !== 0, "The amount can't be zero").refine((n) => Math.abs(n) <= 1_000_000_000, "That's too large"),
  })).max(10),
});

export const paidSchema = z.object({
  reference: z.string().trim().max(80).optional(),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const settingsSchema = z.object({
  bands: z.array(z.object({ upTo: z.number().positive().nullable(), rate: z.number().min(0).max(100) })).min(1).max(12),
  pensionEmployeeRate: z.number().min(0).max(100),
  pensionEmployerRate: z.number().min(0).max(100),
  nhfRate: z.number().min(0).max(100),
  rentReliefRate: z.number().min(0).max(100),
  rentReliefCap: z.number().min(0),
}).superRefine((v, ctx) => {
  v.bands.forEach((b, i) => {
    if (b.upTo === null && i !== v.bands.length - 1) ctx.addIssue({ code: "custom", path: ["bands", i], message: "Only the last band can have no upper limit" });
    if (i > 0 && b.upTo !== null && v.bands[i - 1].upTo !== null && b.upTo <= v.bands[i - 1].upTo) ctx.addIssue({ code: "custom", path: ["bands", i, "upTo"], message: "Each band must end above the one before" });
  });
  if (v.bands.at(-1).upTo !== null) ctx.addIssue({ code: "custom", path: ["bands"], message: "The last band must have no upper limit" });
});
