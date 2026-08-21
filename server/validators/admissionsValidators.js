import { z } from "zod";

export const createApplicationSchema = z.object({
  studentFirstName: z.string().trim().min(1, "First name is required"),
  studentLastName: z.string().trim().min(1, "Last name is required"),
  dateOfBirth: z.coerce.date(),
  gender: z.enum(["male", "female"]),
  nationality: z.string().trim().optional(),
  yearGroupApplyingFor: z.string().trim().min(1, "Select the year group being applied for"),
  boardingPreference: z.enum(["day", "boarding"]).optional(),
  previousSchool: z
    .object({
      name: z.string().trim().optional(),
      lastYearGroup: z.string().trim().optional(),
      address: z.string().trim().optional(),
    })
    .optional(),
  medicalInfo: z
    .object({
      allergies: z.string().trim().optional(),
      conditions: z.string().trim().optional(),
      emergencyContactName: z.string().trim().optional(),
      emergencyContactPhone: z.string().trim().optional(),
    })
    .optional(),
});

// Same shape, used for editing a draft — everything optional since it's a partial update.
export const updateApplicationSchema = createApplicationSchema.partial();

// Staff verify actual receipt — the authoritative record used to gate decisions.
export const documentsChecklistSchema = z.object({
  documentsChecklist: z.array(
    z.object({ name: z.string().trim().min(1), verifiedByStaff: z.boolean() })
  ),
});

// Parents self-report that they've provided a document — a real action for
// them to take, distinct from (and not a substitute for) staff verification.
export const parentDocumentsChecklistSchema = z.object({
  documentsChecklist: z.array(
    z.object({ name: z.string().trim().min(1), submittedByParent: z.boolean() })
  ),
});

export const feeStatusSchema = z.object({
  status: z.enum(["unpaid", "waived", "paid"]),
});

export const scheduleInterviewSchema = z.object({
  scheduledAt: z.coerce.date(),
  location: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  completed: z.boolean().optional(),
  outcome: z.string().trim().optional(),
});

export const scheduleAssessmentSchema = z.object({
  scheduledAt: z.coerce.date().optional(),
  notes: z.string().trim().optional(),
  score: z.coerce.number().min(0).optional(),
  passMark: z.coerce.number().min(0).optional(),
  completed: z.boolean().optional(),
});

export const decisionSchema = z.object({
  outcome: z.enum(["accepted", "waitlisted", "rejected"]),
  notes: z.string().trim().optional(),
  // Explicit escape hatch for legitimate exceptions (e.g. a sibling
  // admission that skips the interview/assessment) — bypasses the
  // readiness checks in recordDecision rather than removing them entirely.
  override: z.boolean().optional(),
});

export const reviewNoteSchema = z.object({
  note: z.string().trim().optional(),
});

export const offerResponseSchema = z.object({
  accepted: z.boolean(),
});
