import { z } from "zod";
import { isValidTime, toMinutes } from "../utils/timetable.js";

const objectId = (msg = "Invalid id") => z.string().regex(/^[a-f\d]{24}$/i, msg);
const time = z.string().refine(isValidTime, "Use 24-hour time like 09:00");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01");

const base = z.object({
  assessmentId: objectId("Select an assessment"),
  date: isoDate,
  startTime: time,
  endTime: time,
  roomId: objectId().nullable().optional(),
  invigilatorIds: z.array(objectId()).max(10).default([]),
  notes: z.string().trim().max(500).optional(),
});

const endAfterStart = { path: ["endTime"], message: "End must be after start" };

export const createSittingSchema = base.refine((v) => toMinutes(v.endTime) > toMinutes(v.startTime), endAfterStart);
export const updateSittingSchema = base.omit({ assessmentId: true }).partial();
