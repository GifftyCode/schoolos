import { z } from "zod";

export const updateReportCardSchema = z.object({
  academicYearId: z.string().trim().min(1),
  termId: z.string().trim().min(1),
  classTeacherComment: z.string().trim().optional(),
  principalComment: z.string().trim().optional(),
  conduct: z.string().trim().optional(),
});

export const publishReportCardSchema = z.object({
  academicYearId: z.string().trim().min(1),
  termId: z.string().trim().min(1),
  published: z.boolean(),
});
