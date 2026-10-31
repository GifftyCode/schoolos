import { z } from "zod";
import { EVENT_TYPES } from "../models/CalendarEvent.js";
import { ALL_ROLES } from "../utils/roles.js";
import { isValidTime, toMinutes } from "../utils/timetable.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-31");
const time = z.string().refine(isValidTime, "Use 24-hour time like 09:30");
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid class");

const base = z.object({
  title: z.string().trim().min(1, "Title is required").max(140),
  description: z.string().trim().max(2000).optional(),
  type: z.enum(EVENT_TYPES).default("event"),
  location: z.string().trim().max(140).optional(),
  startDate: isoDate,
  endDate: isoDate.optional(),
  allDay: z.boolean().default(true),
  startTime: time.nullable().optional(),
  endTime: time.nullable().optional(),
  audienceRoles: z.array(z.enum(ALL_ROLES)).default([]),
  classes: z.array(objectId).default([]),
});

/** Cross-field rules, shared by create and update (update validates the merged result). */
export function eventRuleIssues(e) {
  const issues = [];
  const end = e.endDate ?? e.startDate;
  if (end < e.startDate) issues.push({ path: "endDate", message: "The end date can't be before the start date" });
  if (!e.allDay) {
    if (!e.startTime) issues.push({ path: "startTime", message: "Enter a start time, or mark the event as all day" });
    if (e.startTime && e.endTime && end === e.startDate && toMinutes(e.endTime) <= toMinutes(e.startTime)) {
      issues.push({ path: "endTime", message: "End must be after start" });
    }
  }
  return issues;
}

export const createEventSchema = base.superRefine((v, ctx) => {
  for (const i of eventRuleIssues(v)) ctx.addIssue({ code: "custom", path: [i.path], message: i.message });
});
export const updateEventSchema = base.partial();
