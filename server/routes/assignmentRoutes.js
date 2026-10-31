import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { uploadWork } from "../middleware/upload.js";
import {
  createAssignment, listAssignments, getAssignment, updateAssignment,
  addAttachments, removeAttachment, downloadAttachment,
} from "../controllers/assignmentController.js";
import {
  submitAssignment, getMySubmission, listSubmissions, gradeSubmission, downloadSubmissionFile,
} from "../controllers/submissionController.js";
import {
  createAssignmentSchema, updateAssignmentSchema,
  gradeSubmissionSchema,
} from "../validators/assignmentValidators.js";

const router = Router();

const canManage = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR
);

// Any authenticated role can hit list/get — filtering by role happens
// inside the controller (student: own class; parent: needs ?studentId=;
// teacher: own assignments; leadership: everything).
router.get("/", protect, listAssignments);
router.post("/", protect, canManage, validate(createAssignmentSchema), createAssignment);
router.get("/:id", protect, getAssignment);
router.patch("/:id", protect, canManage, validate(updateAssignmentSchema), updateAssignment);

router.post("/:id/attachments", protect, canManage, uploadWork, addAttachments);
router.delete("/:id/attachments/:fileId", protect, canManage, removeAttachment);
router.get("/:id/attachments/:fileId", protect, downloadAttachment); // access checked inside

router.post("/:id/submissions", protect, authorize(ROLES.STUDENT), uploadWork, submitAssignment);
router.get("/:id/submissions/:studentId/files/:fileId", protect, downloadSubmissionFile); // access checked inside
router.get("/:id/my-submission", protect, authorize(ROLES.STUDENT), getMySubmission);
router.get("/:id/submissions", protect, canManage, listSubmissions);
router.patch("/:id/submissions/:studentId", protect, canManage, validate(gradeSubmissionSchema), gradeSubmission);

export default router;
