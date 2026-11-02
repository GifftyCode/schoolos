import { z } from "zod";
import { LEAVE_TYPE_IDS } from "../utils/leaveTypes.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01");

export const requestLeaveSchema = z.object({
  type: z.enum(LEAVE_TYPE_IDS, { error: "Choose the kind of leave" }),
  startDate: isoDate,
  endDate: isoDate,
  reason: z.string().trim().max(500).optional(),
});

export const decisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(300).optional(),
}).superRefine((v, ctx) => {
  if (v.decision === "reject" && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Tell them why, so they know what to do next" });
});

export const cancelSchema = z.object({ note: z.string().trim().max(300).optional() });

export const policySchema = z.object({
  // Partial: HR may change one kind of leave without restating the rest. (A plain record over an enum would demand every key.)
  entitlements: z.partialRecord(z.enum(LEAVE_TYPE_IDS), z.number().int().min(0).max(366).nullable()),
});
