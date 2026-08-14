import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { createSubject, listSubjects, updateSubject } from "../controllers/subjectController.js";
import { createSubjectSchema, updateSubjectSchema } from "../validators/subjectValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

// Any authenticated user can view subjects (needed everywhere — timetables,
// results, etc.); only academic leadership can create/edit them.
router.get("/", protect, listSubjects);
router.post("/", protect, canManage, validate(createSubjectSchema), createSubject);
router.patch("/:id", protect, canManage, validate(updateSubjectSchema), updateSubject);

export default router;
