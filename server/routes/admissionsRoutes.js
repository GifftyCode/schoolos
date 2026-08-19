import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createApplication, listApplications, getAdmissionsSummary, getApplication,
  updateApplication, submitApplication, withdrawApplication,
  startReview, updateDocumentsChecklist, updateFeeStatus,
  scheduleInterview, scheduleAssessment, recordDecision, respondToOffer,
} from "../controllers/admissionsController.js";
import {
  createApplicationSchema, updateApplicationSchema, documentsChecklistSchema,
  feeStatusSchema, scheduleInterviewSchema, scheduleAssessmentSchema,
  decisionSchema, reviewNoteSchema, offerResponseSchema,
} from "../validators/admissionsValidators.js";

const router = Router();
const staffOnly = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER
);

// Parent + staff (ownership/role checked inside controllers)
router.post("/", protect, authorize(ROLES.PARENT), validate(createApplicationSchema), createApplication);
router.get("/", protect, listApplications);
router.get("/summary", protect, staffOnly, getAdmissionsSummary);
router.get("/:id", protect, getApplication);
router.patch("/:id", protect, validate(updateApplicationSchema), updateApplication);
router.patch("/:id/submit", protect, submitApplication);
router.patch("/:id/withdraw", protect, withdrawApplication);
router.patch("/:id/offer-response", protect, validate(offerResponseSchema), respondToOffer);

// Staff-only workflow actions
router.patch("/:id/review", protect, staffOnly, validate(reviewNoteSchema), startReview);
router.patch("/:id/documents", protect, staffOnly, validate(documentsChecklistSchema), updateDocumentsChecklist);
router.patch("/:id/fee", protect, staffOnly, validate(feeStatusSchema), updateFeeStatus);
router.patch("/:id/interview", protect, staffOnly, validate(scheduleInterviewSchema), scheduleInterview);
router.patch("/:id/assessment", protect, staffOnly, validate(scheduleAssessmentSchema), scheduleAssessment);
router.patch("/:id/decision", protect, staffOnly, validate(decisionSchema), recordDecision);

export default router;
