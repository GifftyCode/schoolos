import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30");

export const createSessionSchema = z.object({
  title: z.string().trim().max(120).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01"),
  startTime: time,
  endTime: time,
  slotMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(60, "At most 60 minutes"),
  mode: z.enum(["in_person", "online"]).default("in_person"),
  location: z.string().trim().max(120).optional(),
  onlineLink: z.string().trim().url("Enter a full link starting with https://").max(300).optional().or(z.literal("")),
}).superRefine((v, ctx) => {
  if (v.endTime <= v.startTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "The end must be after the start" });
  if (v.mode === "online" && !v.onlineLink) ctx.addIssue({ code: "custom", path: ["onlineLink"], message: "Add the meeting link for online sessions" });
});

export const bookSchema = z.object({
  studentId: z.string().min(1, "Choose which child the meeting is about"),
  start: time,
  note: z.string().trim().max(300).optional(),
});

export const unbookSchema = z.object({
  start: time,
  reason: z.string().trim().max(300).optional(),
});
