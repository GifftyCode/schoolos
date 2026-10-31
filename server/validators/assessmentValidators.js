import { z } from "zod";

export const createAssessmentSchema = z.object({
  classId: z.string().trim().min(1, "Select a class"),
  subjectId: z.string().trim().min(1, "Select a subject"),
  termId: z.string().trim().min(1, "Select a term"),
  name: z.string().trim().min(1, "Name is required"),
  type: z.enum(["exam", "test", "coursework", "quiz"]).optional(),
  maxScore: z.coerce.number().positive().optional(),
  weight: z.coerce.number().min(0).optional(),
  date: z.coerce.date().optional(),
});

export const updateAssessmentSchema = z.object({
  name: z.string().trim().min(1).optional(),
  type: z.enum(["exam", "test", "coursework", "quiz"]).optional(),
  maxScore: z.coerce.number().positive().optional(),
  weight: z.coerce.number().min(0).optional(),
  date: z.coerce.date().optional(),
});

const resultEntrySchema = z.object({
  studentId: z.string().trim().min(1),
  score: z.coerce.number().min(0),
  comment: z.string().trim().optional(),
});

export const enterResultsSchema = z.object({
  entries: z.array(resultEntrySchema).min(1, "At least one student is required"),
});

export const returnAssessmentSchema = z.object({
  note: z.string().trim().min(3, "Tell the teacher what to fix").max(500),
});

export const publishAssessmentSchema = z.object({
  /** Publish even though some students have no mark yet. */
  allowMissing: z.boolean().optional(),
});

export const unpublishAssessmentSchema = z.object({
  note: z.string().trim().max(500).optional(),
});
