// Mirrors server/utils/roles.js. Keep these two files in sync — if a role
// is added on the backend, add it here too before wiring UI for it.
export const ROLES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  PRINCIPAL: "principal",
  VICE_PRINCIPAL: "vice_principal",
  TEACHER: "teacher",
  FORM_TUTOR: "form_tutor",
  PARENT: "parent",
  STUDENT: "student",
  ACCOUNTANT: "accountant",
  ADMISSIONS_OFFICER: "admissions_officer",
  HR_MANAGER: "hr_manager",
  LIBRARIAN: "librarian",
  TRANSPORT_MANAGER: "transport_manager",
  NURSE: "nurse",
  STOREKEEPER: "storekeeper",
  GATE_OFFICER: "gate_officer",
} as const);

export type Role = (typeof ROLES)[keyof typeof ROLES];

// Roles selectable when an admin creates a "staff" account (excludes
// parent/student, which have their own dedicated creation flows).
export const STAFF_ROLES: Role[] = (Object.values(ROLES) as Role[]).filter(
  (r) => r !== ROLES.PARENT && r !== ROLES.STUDENT
);

export const ROLE_LABELS: Record<Role, string> = {
  [ROLES.SUPER_ADMIN]: "Super Administrator",
  [ROLES.ADMIN]: "School Administrator",
  [ROLES.PRINCIPAL]: "Principal",
  [ROLES.VICE_PRINCIPAL]: "Vice Principal",
  [ROLES.TEACHER]: "Teacher",
  [ROLES.FORM_TUTOR]: "Form Tutor",
  [ROLES.PARENT]: "Parent",
  [ROLES.STUDENT]: "Student",
  [ROLES.ACCOUNTANT]: "Accountant",
  [ROLES.ADMISSIONS_OFFICER]: "Admissions Officer",
  [ROLES.HR_MANAGER]: "HR Manager",
  [ROLES.LIBRARIAN]: "Librarian",
  [ROLES.TRANSPORT_MANAGER]: "Transport Manager",
  [ROLES.NURSE]: "School Nurse",
  [ROLES.STOREKEEPER]: "Storekeeper",
  [ROLES.GATE_OFFICER]: "Gate Officer",
};
