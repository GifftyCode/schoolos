import { z } from "zod";

const channels = z.object({ inApp: z.boolean().optional(), email: z.boolean().optional(), sms: z.boolean().optional() });

export const updatePreferencesSchema = z.object({
  preferences: z.record(z.string(), channels).optional(),
  phone: z.string().trim().max(30).optional(),
});
