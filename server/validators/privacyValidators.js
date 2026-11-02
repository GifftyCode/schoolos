import { z } from "zod";
const id = z.string().regex(/^[0-9a-f]{24}$/i, "Invalid id");
export const openSchema = z.object({ subjectId: id.optional(), reason: z.string().trim().max(500).optional() });
export const decisionSchema = z.object({ decision: z.enum(["approve", "decline"]), note: z.string().trim().max(500).optional() });
