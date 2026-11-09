// Single source of truth for roles. Every model/middleware/route imports from here
// instead of hardcoding role strings, so adding a new role never means hunting
// through the codebase.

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
});

export const ALL_ROLES = Object.values(ROLES);

// Roles considered "staff" (as opposed to parent/student) — useful for
// blanket checks like "only staff can see the internal directory".
export const STAFF_ROLES = ALL_ROLES.filter(
  (r) => r !== ROLES.PARENT && r !== ROLES.STUDENT
);
