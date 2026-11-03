import { z } from "zod";

const channels = z.object({ inApp: z.boolean().optional(), email: z.boolean().optional(), sms: z.boolean().optional(), whatsapp: z.boolean().optional() });

export const updatePreferencesSchema = z.object({
  preferences: z.record(z.string(), channels).optional(),
  phone: z.string().trim().max(30).optional(),
  /** The person agrees (true) or withdraws (false) permission to be messaged on WhatsApp. */
  whatsappConsent: z.boolean().optional(),
});
