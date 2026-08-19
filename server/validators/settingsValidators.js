import { z } from "zod";

export const updateSettingsSchema = z.object({
  schoolName: z.string().trim().min(1).optional(),
  shortName: z.string().trim().max(10, "Keep short name to 10 characters or fewer").optional(),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  currency: z
    .string()
    .trim()
    .length(3, "Use a 3-letter ISO currency code, e.g. NGN, USD")
    .toUpperCase()
    .optional(),
  timezone: z.string().trim().optional(),
  studentEmailDomain: z
    .string()
    .trim()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, "Enter a valid domain, e.g. students.ivoryhall.edu")
    .optional(),
  admissionsApplicationFee: z.coerce.number().min(0).optional(),
});

const gradingBandSchema = z.object({
  grade: z.string().trim().min(1),
  minScore: z.number().min(0).max(100),
  maxScore: z.number().min(0).max(100),
  remark: z.string().trim().optional(),
});

export const updateGradingBandsSchema = z.object({
  gradingBands: z.array(gradingBandSchema).min(1, "At least one grading band is required"),
});

export const createAcademicYearSchema = z
  .object({
    label: z.string().trim().min(1, "e.g. 2026/2027"),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });

export const createTermSchema = z
  .object({
    name: z.string().trim().min(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });
