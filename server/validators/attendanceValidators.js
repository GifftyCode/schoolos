import { z } from "zod";

const entrySchema = z.object({
  studentId: z.string().trim().min(1),
  status: z.enum(["present", "absent", "late", "excused"]),
  remarks: z.string().trim().optional(),
});

export const markAttendanceSchema = z.object({
  classId: z.string().trim().min(1, "Select a class"),
  date: z.coerce.date(),
  entries: z.array(entrySchema).min(1, "At least one student is required"),
});
