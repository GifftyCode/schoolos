import { z } from "zod";
import { BEHAVIOUR_CATEGORIES, BEHAVIOUR_KINDS } from "../models/BehaviourRecord.js";
import { DOCUMENT_CATEGORIES } from "../models/StudentDocument.js";

const text = (max) => z.string().trim().max(max).optional();

export const updateHealthSchema = z.object({
  bloodGroup: z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).optional(),
  genotype: z.enum(["", "AA", "AS", "AC", "SS", "SC"]).optional(),
  allergies: text(500),
  conditions: text(500),
  medications: text(500),
  dietaryNotes: text(300),
  doctorName: text(100),
  doctorPhone: text(30),
  emergencyContactName: text(100),
  emergencyContactPhone: text(30),
  authorisedPickup: z
    .array(z.object({ name: z.string().trim().min(1, "Name is required").max(100), relationship: text(60), phone: text(30) }))
    .max(6, "At most 6 authorised pick-up people")
    .optional(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-31");

export const createBehaviourSchema = z.object({
  kind: z.enum(BEHAVIOUR_KINDS),
  category: z.enum(BEHAVIOUR_CATEGORIES).default("other"),
  /** Magnitude 0–10; the sign comes from the kind (merits add, concerns and sanctions subtract). */
  points: z.coerce.number().int().min(0, "Points can't be negative").max(10, "Use 10 points or fewer").default(1),
  description: z.string().trim().min(3, "Describe what happened").max(1000),
  date: isoDate.optional(),
  staffOnly: z.boolean().default(false),
});
export const updateBehaviourSchema = createBehaviourSchema.partial();

export const documentFieldsSchema = z.object({
  title: z.string().trim().min(1, "Give the document a title").max(140),
  category: z.enum(DOCUMENT_CATEGORIES).default("other"),
  sharedWithFamily: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
});
