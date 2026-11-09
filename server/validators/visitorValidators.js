import { z } from "zod";
import { PURPOSES } from "../models/Visitor.js";

const text = (n) => z.string().trim().max(n).optional();

export const expectSchema = z.object({
  name: z.string().trim().min(2, "Enter the visitor's name").max(120),
  phone: text(30), organisation: text(120), notes: text(400),
  purpose: z.enum(PURPOSES).default("meeting"),
  expectedAt: z.coerce.date({ error: "Choose when they are expected" }),
});

export const checkInSchema = z.object({
  visitorId: z.string().optional(),
  name: text(120), phone: text(30), organisation: text(120), notes: text(400),
  purpose: z.enum(PURPOSES, { error: "Choose why they are here" }),
  hostId: z.string().optional(),
  studentId: z.string().optional(),
  collectorKey: z.string().max(60).optional(),
  override: z.boolean().default(false),
  vehiclePlate: text(20),
  idType: z.enum(["none", "national_id", "passport", "drivers_licence", "staff_card", "other"]).default("none"),
  idLast4: z.string().trim().regex(/^[A-Za-z0-9]{0,4}$/, "Only the last 4 characters of an ID number").optional(),
});

export const denySchema = z.object({ reason: z.string().trim().min(3, "Say why, so there's a record").max(300) });
export const purgeSchema = z.object({ months: z.coerce.number().int().min(6, "Keep visitor details for at least 6 months").max(120) });
