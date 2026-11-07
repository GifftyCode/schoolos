import { z } from "zod";
import { CATEGORIES, FEE_CATEGORIES } from "../models/Scholarship.js";

const optionalDate = z.preprocess((v) => (v === "" || v === null ? null : v), z.coerce.date().nullable()).optional();

const fields = {
  name: z.string().trim().min(2, "Give the award a name").max(120),
  category: z.enum(CATEGORIES).default("other"),
  sponsor: z.string().trim().max(120).optional(),
  kind: z.enum(["percent", "fixed"], { error: "Choose a percentage or a fixed amount" }),
  value: z.coerce.number().positive("Enter how much it takes off").max(100_000_000),
  covers: z.array(z.enum(FEE_CATEGORIES)).max(8).default([]),
  capPerInvoice: z.preprocess((v) => (v === "" || v === null ? null : v), z.coerce.number().positive().max(100_000_000).nullable()).optional(),
  termIds: z.array(z.string()).max(12).default([]),
  conditions: z.string().trim().max(400).optional(),
  reviewDate: optionalDate,
  notes: z.string().trim().max(500).optional(),
};
const percentOk = (v, ctx) => { if (v.kind === "percent" && v.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "A percentage can't be more than 100" }); };

export const createScholarshipSchema = z.object({
  studentId: z.string().min(1, "Choose the student"),
  academicYearId: z.string().min(1, "Choose the academic year"),
  applyNow: z.boolean().default(false),
  ...fields,
}).superRefine(percentOk);

export const updateScholarshipSchema = z.object({
  name: fields.name.optional(), category: z.enum(CATEGORIES).optional(), sponsor: fields.sponsor, value: fields.value.optional(), kind: z.enum(["percent", "fixed"]).optional(),
  covers: z.array(z.enum(FEE_CATEGORIES)).max(8).optional(), capPerInvoice: fields.capPerInvoice, termIds: z.array(z.string()).max(12).optional(), conditions: fields.conditions, reviewDate: fields.reviewDate, notes: fields.notes,
}).superRefine((v, ctx) => { if (v.kind === "percent" && v.value !== undefined && v.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "A percentage can't be more than 100" }); });

export const reasonSchema = z.object({ reason: z.string().trim().max(300).optional() });
