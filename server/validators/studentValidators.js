import { z } from "zod";

const guardianSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  phone: z.string().trim().optional(),
  relationship: z.string().trim().optional().default("Parent"),
  isPrimary: z.boolean().optional().default(true),
});

export const createStudentSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  dateOfBirth: z.coerce.date(),
  gender: z.enum(["male", "female"]),
  nationality: z.string().trim().optional(),
  yearGroup: z.string().trim().optional(),
  boardingStatus: z.enum(["day", "boarding"]).optional(),
  allergies: z.string().trim().optional(),
  emergencyContactName: z.string().trim().optional(),
  emergencyContactPhone: z.string().trim().optional(),
  // At least one guardian required; guardian is looked up by email or created.
  guardians: z.array(guardianSchema).min(1, "At least one guardian is required"),
});

export const updateStudentSchema = z.object({
  yearGroup: z.string().trim().optional(),
  boardingStatus: z.enum(["day", "boarding"]).optional(),
  status: z.enum(["active", "inactive", "graduated", "withdrawn"]).optional(),
  allergies: z.string().trim().optional(),
  emergencyContactName: z.string().trim().optional(),
  emergencyContactPhone: z.string().trim().optional(),
});
