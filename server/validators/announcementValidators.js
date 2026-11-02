import { z } from "zod";
import { PRIORITIES } from "../models/Announcement.js";
import { ALL_ROLES } from "../utils/roles.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid class");
const audience = {
  audienceRoles: z.array(z.enum(ALL_ROLES)).max(ALL_ROLES.length).default([]),
  classes: z.array(objectId).max(100).default([]),
};
const expiresAt = z.coerce.date().nullable().optional();

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(140),
  body: z.string().trim().min(1, "Write the announcement").max(5000),
  priority: z.enum(PRIORITIES).default("normal"),
  ...audience,
  expiresAt,
  /** Create and send in one step. */
  publish: z.boolean().default(false),
});

// Once published the audience is locked, so only the wording and expiry may change.
export const updateAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  body: z.string().trim().min(1).max(5000).optional(),
  priority: z.enum(PRIORITIES).optional(),
  // No defaults here: leaving them out must mean "unchanged", not "everyone".
  audienceRoles: z.array(z.enum(ALL_ROLES)).max(ALL_ROLES.length).optional(),
  classes: z.array(objectId).max(100).optional(),
  expiresAt,
});

export const audiencePreviewSchema = z.object(audience);
