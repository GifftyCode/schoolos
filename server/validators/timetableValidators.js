import { z } from "zod";
import { isValidTime, toMinutes } from "../utils/timetable.js";

const objectId = (msg = "Invalid id") => z.string().regex(/^[a-f\d]{24}$/i, msg);
const time = z.string().refine(isValidTime, "Use 24-hour time like 08:30");
const day = z.coerce.number().int().min(1, "Choose Monday–Friday").max(5, "Choose Monday–Friday");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-31");

const slotBase = z.object({
  name: z.string().trim().min(1, "Name is required"),
  kind: z.enum(["lesson", "break", "lunch", "assembly"]).default("lesson"),
  startTime: time,
  endTime: time,
});
const endAfterStart = (v) => !v.startTime || !v.endTime || toMinutes(v.endTime) > toMinutes(v.startTime);

export const createSlotSchema = slotBase.refine(endAfterStart, { path: ["endTime"], message: "End must be after start" });
export const updateSlotSchema = slotBase.partial().refine(endAfterStart, { path: ["endTime"], message: "End must be after start" });

export const createRoomSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  type: z.enum(["classroom", "laboratory", "hall", "library", "gym", "studio", "other"]).default("classroom"),
  capacity: z.coerce.number().int().positive().nullable().optional(),
});
export const updateRoomSchema = createRoomSchema.partial().extend({
  status: z.enum(["active", "archived"]).optional(),
});

export const createEntrySchema = z.object({
  classId: objectId("Select a class"),
  termId: objectId("Select a term"),
  subjectId: objectId("Select a subject"),
  slotId: objectId("Select a period"),
  dayOfWeek: day,
  roomId: objectId().nullable().optional(),
});
export const updateEntrySchema = z.object({
  slotId: objectId().optional(),
  dayOfWeek: day.optional(),
  roomId: objectId().nullable().optional(),
});
export const copyTermSchema = z.object({
  fromTermId: objectId("Select the term to copy from"),
  toTermId: objectId("Select the term to copy to"),
  classId: objectId().optional(),
});

export const createSubstitutionSchema = z.object({
  entryId: objectId("Select a lesson"),
  date: isoDate,
  substituteId: objectId("Select a substitute teacher"),
  reason: z.string().trim().max(200).optional(),
});
