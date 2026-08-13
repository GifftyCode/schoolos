import { z } from "zod";
import { ROLES, ALL_ROLES } from "../utils/roles.js";

// Any role except parent/student can be created as "staff" (parents self-register,
// students are created via the student endpoint which also creates their guardian link).
const STAFF_ROLES = ALL_ROLES.filter((r) => r !== ROLES.PARENT && r !== ROLES.STUDENT);

export const createStaffSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  phone: z.string().trim().optional(),
  role: z.enum(STAFF_ROLES, { errorMap: () => ({ message: "Select a valid staff role" }) }),
  department: z.string().trim().optional(),
  jobTitle: z.string().trim().optional(),
  employmentType: z.enum(["full_time", "part_time", "contract"]).optional(),
});

export const updateStaffSchema = z.object({
  department: z.string().trim().optional(),
  jobTitle: z.string().trim().optional(),
  employmentType: z.enum(["full_time", "part_time", "contract"]).optional(),
  status: z.enum(["active", "on_leave", "inactive"]).optional(),
  phone: z.string().trim().optional(),
});
