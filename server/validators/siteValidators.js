import { z } from "zod";
import { NEWS_KINDS } from "../models/NewsPost.js";

const t = (n) => z.string().trim().max(n);
const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Invalid picture");
const pair = (a, b, an, bn) => z.object({ [a]: t(an).min(1), [b]: t(bn) });
const url = z.string().trim().max(200).refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Use a full https:// link");

export const contentSchema = z.object({
  hero: z.object({ eyebrow: t(80), headline: t(120), subline: t(300) }).partial(), // the hero photo is chosen with its own endpoint
  stats: z.array(pair("value", "label", 40, 60)).max(4),
  about: z.object({ story: t(4000), values: z.array(pair("title", "text", 60, 300)).max(6) }).partial(),
  programmes: z.array(pair("title", "text", 60, 300)).max(8),
  admissions: z.object({ intro: t(3000), steps: z.array(pair("title", "text", 60, 300)).max(8), requirements: z.array(t(200).min(1)).max(12) }).partial(),
  contact: z.object({ address: t(300), phone: t(40), email: t(120).refine((v) => v === "" || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email"), hours: t(200) }).partial(),
  social: z.object({ facebook: url, instagram: url, x: url, youtube: url }).partial(),
  seo: z.object({ title: t(70), description: t(170) }).partial(),
}).partial();

export const newsSchema = z.object({
  title: t(140).min(3, "Give the post a title"), kind: z.enum(NEWS_KINDS).default("news"),
  summary: t(240).min(10, "Add a short summary"), body: t(12000).min(20, "Write the post"),
  eventDate: z.string().datetime({ offset: true }).optional().nullable(),
  publish: z.boolean().default(false),
  coverId: objectId.nullable().optional(),
});
// Written out (not .partial() of the above) so an edit never resets `kind` or `publish` to their create-time defaults.
export const newsUpdateSchema = z.object({
  title: t(140).min(3), kind: z.enum(NEWS_KINDS), summary: t(240).min(10), body: t(12000).min(20),
  eventDate: z.string().datetime({ offset: true }).nullable(), publish: z.boolean(), coverId: objectId.nullable(),
}).partial();
export const enquiryUpdateSchema = z.object({ status: z.enum(["new", "replied", "closed"]), note: t(500).optional() });

export const imageUpdateSchema = z.object({ alt: t(160).min(3, "Describe the picture in a few words"), caption: t(200), gallery: z.boolean(), order: z.number().int().min(0).max(100000) }).partial();
export const heroSchema = z.object({ imageId: objectId.nullable() });
