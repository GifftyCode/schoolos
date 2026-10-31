import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createAssessment, listAssessments, getAssessment, updateAssessment,
  submitAssessment, returnAssessment, publishAssessment, unpublishAssessment,
} from "../controllers/assessmentController.js";
import {
  enterResults, getResultsSheet, getStudentResults, getMyResults,
} from "../controllers/resultController.js";
import {
  createAssessmentSchema, updateAssessmentSchema, enterResultsSchema,
  returnAssessmentSchema, publishAssessmentSchema, unpublishAssessmentSchema,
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

// Moderation: teachers submit; only leadership approves, returns or unpublishes.
const moderate = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);
router.post("/:id/submit", protect, canManage, submitAssessment);
router.post("/:id/return", protect, moderate, validate(returnAssessmentSchema), returnAssessment);
router.post("/:id/publish", protect, moderate, validate(publishAssessmentSchema), publishAssessment);
router.post("/:id/unpublish", protect, moderate, validate(unpublishAssessmentSchema), unpublishAssessment);

router.post("/:id/results", protect, canManage, validate(enterResultsSchema), enterResults);
router.get("/:id/results", protect, canManage, getResultsSheet);

export default router;
