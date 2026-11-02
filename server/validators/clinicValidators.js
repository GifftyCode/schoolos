import { z } from "zod";
import { OUTCOMES } from "../models/ClinicVisit.js";

const objectId = (what) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${what}`);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01");
const optionalDate = z.union([isoDate, z.literal(""), z.null()]).transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)).optional();
const num = (min, max) => z.union([z.coerce.number().min(min).max(max), z.literal(""), z.null()]).transform((v) => (v === "" || v === null ? undefined : v)).optional();

export const visitSchema = z.object({
  studentId: objectId("student"),
  complaint: z.string().trim().min(2, "What was the problem?").max(200),
  symptoms: z.string().trim().max(500).optional(),
  temperature: num(30, 45),
  pulse: num(20, 250),
  assessment: z.string().trim().max(500).optional(),
  treatment: z.string().trim().max(500).optional(),
  medications: z.array(z.object({
    name: z.string().trim().min(1, "Name the medicine").max(80),
    dose: z.string().trim().max(60).optional(),
    stockItem: objectId("medicine").optional(),
    quantity: z.coerce.number().positive().max(10_000).optional(),
  })).max(8).default([]),
  outcome: z.enum(OUTCOMES, { error: "Say what happened next" }),
  notes: z.string().trim().max(500).optional(),
  followUpDate: optionalDate,
  visitedAt: z.string().datetime().optional(),
});

export const editVisitSchema = z.object({
  symptoms: z.string().trim().max(500).optional(),
  assessment: z.string().trim().max(500).optional(),
  treatment: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  outcome: z.enum(OUTCOMES).optional(),
  followUpDate: optionalDate,
});

export const stockSchema = z.object({
  name: z.string().trim().min(1, "Name the medicine").max(80),
  unit: z.string().trim().min(1).max(20).default("tablets"),
  quantity: z.coerce.number().min(0).max(1_000_000).default(0),
  reorderLevel: z.coerce.number().min(0).max(1_000_000).default(0),
  expiryDate: optionalDate,
  batch: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(200).optional(),
});
export const updateStockSchema = z.object({
  name: stockSchema.shape.name.optional(), unit: z.string().trim().min(1).max(20).optional(), reorderLevel: z.coerce.number().min(0).max(1_000_000).optional(),
  expiryDate: optionalDate, batch: z.string().trim().max(40).optional(), notes: z.string().trim().max(200).optional(),
});
export const adjustSchema = z.object({
  delta: z.coerce.number().refine((n) => n !== 0, "Enter how many were added or removed").refine((n) => Math.abs(n) <= 1_000_000),
  reason: z.string().trim().min(3, "Say why, so the count can be explained").max(120),
});

export const immunisationSchema = z.object({
  vaccine: z.string().trim().min(1, "Which vaccine?").max(80),
  dose: z.string().trim().max(20).optional(),
  dateGiven: isoDate,
  batch: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(200).optional(),
});
