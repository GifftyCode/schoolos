import { z } from "zod";

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required"),
  code: z.string().trim().min(1, "Subject code is required").max(10, "Keep the code short, e.g. MTH"),
  department: z.string().trim().optional(),
  description: z.string().trim().optional(),
});

export const updateSubjectSchema = z.object({
  name: z.string().trim().min(1).optional(),
  department: z.string().trim().optional(),
  description: z.string().trim().optional(),
  isActive: z.boolean().optional(),
});
