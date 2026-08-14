import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createClass, listClasses, getClass, updateClass, setClassTeacher,
  addClassSubject, removeClassSubject, getClassStudents,
  addStudentToClass, removeStudentFromClass,
} from "../controllers/classController.js";
import {
  createClassSchema, updateClassSchema, setClassTeacherSchema,
  addClassSubjectSchema, addStudentToClassSchema,
} from "../validators/classValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

// Viewing classes/rosters: any staff role (teachers need this for their own
// classes; broader staff need it for cross-school visibility).
router.get("/", protect, listClasses);
router.post("/", protect, canManage, validate(createClassSchema), createClass);
router.get("/:id", protect, getClass);
router.patch("/:id", protect, canManage, validate(updateClassSchema), updateClass);

router.patch("/:id/teacher", protect, canManage, validate(setClassTeacherSchema), setClassTeacher);

router.post("/:id/subjects", protect, canManage, validate(addClassSubjectSchema), addClassSubject);
router.delete("/:id/subjects/:subjectId", protect, canManage, removeClassSubject);

router.get("/:id/students", protect, getClassStudents);
router.post("/:id/students", protect, canManage, validate(addStudentToClassSchema), addStudentToClass);
router.delete("/:id/students/:studentId", protect, canManage, removeStudentFromClass);

export default router;
