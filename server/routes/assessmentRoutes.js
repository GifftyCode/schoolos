import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createAssessment, listAssessments, getAssessment, updateAssessment,
} from "../controllers/assessmentController.js";
import {
  enterResults, getResultsSheet, getStudentResults, getMyResults,
} from "../controllers/resultController.js";
import {
  createAssessmentSchema, updateAssessmentSchema, enterResultsSchema,
} from "../validators/assessmentValidators.js";

const router = Router();

const canManage = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR
);

// Specific literal paths before /:id — same rule as every other module here.
router.get("/results/me", protect, authorize(ROLES.STUDENT), getMyResults);
router.get("/results/student/:studentId", protect, getStudentResults); // ownership checked inside

router.get("/", protect, listAssessments);
router.post("/", protect, canManage, validate(createAssessmentSchema), createAssessment);
router.get("/:id", protect, getAssessment);
router.patch("/:id", protect, canManage, validate(updateAssessmentSchema), updateAssessment);

router.post("/:id/results", protect, canManage, validate(enterResultsSchema), enterResults);
router.get("/:id/results", protect, canManage, getResultsSheet);

export default router;
