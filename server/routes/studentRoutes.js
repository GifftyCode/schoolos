import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createStudent, listStudents, getStudent, getMyChildren, updateStudent, withdrawStudent,
} from "../controllers/studentController.js";
import { createStudentSchema, updateStudentSchema } from "../validators/studentValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER);

router.post("/", protect, canManage, validate(createStudentSchema), createStudent);
router.get("/", protect, authorize(...[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER, ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL]), listStudents);
router.get("/me/children", protect, authorize(ROLES.PARENT), getMyChildren);
router.get("/:id", protect, getStudent); // fine-grained access control is inside the controller
router.patch("/:id", protect, canManage, validate(updateStudentSchema), updateStudent);
router.patch("/:id/withdraw", protect, canManage, withdrawStudent);

export default router;
