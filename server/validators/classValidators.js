import { z } from "zod";

export const createClassSchema = z.object({
  name: z.string().trim().min(1, "Class name is required"),
  yearGroup: z.string().trim().min(1, "Year group is required"),
  academicYearId: z.string().trim().min(1, "Select an academic year"),
  capacity: z.coerce.number().int().positive().optional(),
});

export const updateClassSchema = z.object({
  name: z.string().trim().min(1).optional(),
  yearGroup: z.string().trim().min(1).optional(),
  capacity: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const setClassTeacherSchema = z.object({
  staffId: z.string().trim().min(1, "Select a staff member"),
});

export const addClassSubjectSchema = z.object({
  subjectId: z.string().trim().min(1, "Select a subject"),
  teacherId: z.string().trim().optional(),
});

export const addStudentToClassSchema = z.object({
  studentId: z.string().trim().min(1, "Select a student"),
});
