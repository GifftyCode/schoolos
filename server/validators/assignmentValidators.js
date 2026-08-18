import { z } from "zod";

export const createAssignmentSchema = z.object({
  classId: z.string().trim().min(1, "Select a class"),
  subjectId: z.string().trim().min(1, "Select a subject"),
  title: z.string().trim().min(1, "Title is required"),
  instructions: z.string().trim().min(1, "Instructions are required"),
  resourceUrl: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  dueDate: z.coerce.date(),
  maxScore: z.coerce.number().int().positive().optional(),
  allowLateSubmission: z.boolean().optional(),
});

export const updateAssignmentSchema = z.object({
  title: z.string().trim().min(1).optional(),
  instructions: z.string().trim().min(1).optional(),
  resourceUrl: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  dueDate: z.coerce.date().optional(),
  maxScore: z.coerce.number().int().positive().optional(),
  allowLateSubmission: z.boolean().optional(),
});

export const submitAssignmentSchema = z
  .object({
    content: z.string().trim().optional(),
    resourceUrl: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  })
  .refine((d) => (d.content && d.content.length > 0) || (d.resourceUrl && d.resourceUrl.length > 0), {
    message: "Submit some text or a resource link",
    path: ["content"],
  });

export const gradeSubmissionSchema = z.object({
  score: z.coerce.number().min(0, "Score can't be negative"),
  feedback: z.string().trim().optional(),
});
