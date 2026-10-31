import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  markAttendance, getAttendanceSheet, getStudentAttendance,
  getMyAttendance, getClassAttendanceSummary,
} from "../controllers/attendanceController.js";
import {
  markSubjectAttendance, getSubjectAttendanceSheet,
  getStudentSubjectAttendance, getMySubjectAttendance, listMyLessons,
} from "../controllers/subjectAttendanceController.js";
import { markAttendanceSchema } from "../validators/attendanceValidators.js";
import { markSubjectAttendanceSchema } from "../validators/subjectAttendanceValidators.js";

const router = Router();

// Roles that can ever mark/view a class attendance sheet — fine-grained
// "do you actually teach THIS class" ownership is checked inside the
// controller (assertCanMarkClass), this is just the outer role gate.
const canMark = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR
);

// Daily register (class-teacher-only, enforced inside the controller)
router.post("/", protect, canMark, validate(markAttendanceSchema), markAttendance);
router.get("/", protect, canMark, getAttendanceSheet);
router.get("/me", protect, authorize(ROLES.STUDENT), getMyAttendance);
router.get("/student/:studentId", protect, getStudentAttendance); // ownership checked inside
router.get("/class/:classId/summary", protect, canMark, getClassAttendanceSummary);

// Subject-level attendance (subject-teacher-only, enforced inside the controller)
router.post("/subject", protect, canMark, validate(markSubjectAttendanceSchema), markSubjectAttendance);
router.get("/subject", protect, canMark, getSubjectAttendanceSheet);
router.get("/lessons", protect, canMark, listMyLessons); // timetable-driven: today's lessons to take
router.get("/subject/me", protect, authorize(ROLES.STUDENT), getMySubjectAttendance);
router.get("/subject/student/:studentId", protect, getStudentSubjectAttendance); // ownership checked inside

export default router;
