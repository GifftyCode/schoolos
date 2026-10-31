import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createStudent, listStudents, getStudent, getMyChildren, updateStudent, withdrawStudent,
} from "../controllers/studentController.js";
import { createStudentSchema, updateStudentSchema } from "../validators/studentValidators.js";
import { getProfile, getMyProfile, updateHealth } from "../controllers/studentProfileController.js";
import { listBehaviour, createBehaviour, updateBehaviour, deleteBehaviour } from "../controllers/behaviourController.js";
import { listDocuments, uploadStudentDocument, downloadStudentDocument, deleteStudentDocument } from "../controllers/studentDocumentController.js";
import { updateHealthSchema, createBehaviourSchema, updateBehaviourSchema } from "../validators/studentProfileValidators.js";
import { uploadDocument } from "../middleware/upload.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER);

router.post("/", protect, canManage, validate(createStudentSchema), createStudent);
router.get("/", protect, authorize(...[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER, ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL]), listStudents);
router.get("/me/children", protect, authorize(ROLES.PARENT), getMyChildren);
router.get("/me/profile", protect, authorize(ROLES.STUDENT), getMyProfile);
router.get("/:id", protect, getStudent);

// Student 360 profile. What each role may see/do is decided in utils/studentProfileAccess.js,
// and whether the student is visible at all by assertCanViewStudent.
router.get("/:id/profile", protect, getProfile);
router.patch("/:id/health", protect, validate(updateHealthSchema), updateHealth);
router.get("/:id/behaviour", protect, listBehaviour);
router.post("/:id/behaviour", protect, validate(createBehaviourSchema), createBehaviour);
router.patch("/:id/behaviour/:recordId", protect, validate(updateBehaviourSchema), updateBehaviour);
router.delete("/:id/behaviour/:recordId", protect, deleteBehaviour);
router.get("/:id/documents", protect, listDocuments);
router.post("/:id/documents", protect, uploadDocument, uploadStudentDocument);
router.get("/:id/documents/:docId/download", protect, downloadStudentDocument);
router.delete("/:id/documents/:docId", protect, deleteStudentDocument); // fine-grained access control is inside the controller
router.patch("/:id", protect, canManage, validate(updateStudentSchema), updateStudent);
router.patch("/:id/withdraw", protect, canManage, withdrawStudent);

export default router;
