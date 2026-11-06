import { z } from "zod";

const entrySchema = z.object({
  studentId: z.string().trim().min(1),
  status: z.enum(["present", "absent", "late", "excused"]),
  remarks: z.string().trim().optional(),
  /**
   * What the person's screen showed for this student when they opened the register (null = no mark yet). Sent when a
   * register is saved later, for example after being taken with no signal. If someone else has changed the mark since,
   * it isn't overwritten: it comes back as a conflict. Left out, the save simply replaces whatever is there.
   */
  baseline: z.enum(["present", "absent", "late", "excused"]).nullable().optional(),
});

export const markSubjectAttendanceSchema = z.object({
  classId: z.string().trim().min(1, "Select a class"),
  subjectId: z.string().trim().min(1, "Select a subject"),
  /** Timetable period. When set, the mark is validated against the timetable. */
  slotId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid period").optional(),
  date: z.coerce.date(),
  entries: z.array(entrySchema).min(1, "At least one student is required"),
});
