import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/quizController.js";
import { createQuizSchema, updateQuizSchema, answersSchema, submitSchema, awardsSchema, gradebookSchema } from "../validators/quizValidators.js";

const router = Router();
router.use(protect);

const makers = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.TEACHER, ROLES.FORM_TUTOR);
const students = authorize(ROLES.STUDENT);

// Students. (Fixed paths come before "/:id".)
router.get("/mine", students, c.myQuizzes);
router.get("/attempts/:attemptId", students, c.getAttempt);
router.put("/attempts/:attemptId/answers", students, validate(answersSchema), c.saveAnswers);
router.post("/attempts/:attemptId/submit", students, validate(submitSchema), c.submitAttempt);
router.get("/child/:studentId", authorize(ROLES.PARENT, ROLES.STUDENT), c.childResults);

// Teachers and leaders.
router.get("/attempts/:attemptId/review", makers, c.reviewAttempt);
router.patch("/attempts/:attemptId/awards", makers, validate(awardsSchema), c.overrideAwards);
router.get("/", makers, c.listQuizzes);
router.post("/", makers, validate(createQuizSchema), c.createQuiz);
router.get("/:id", makers, c.getQuiz);
router.put("/:id", makers, validate(updateQuizSchema), c.updateQuiz);
router.delete("/:id", makers, c.deleteQuiz);
router.post("/:id/publish", makers, c.publishQuiz);
router.post("/:id/close", makers, c.closeQuiz);
router.post("/:id/reopen", makers, c.reopenQuiz);
router.get("/:id/results", makers, c.quizResults);
router.post("/:id/gradebook", makers, validate(gradebookSchema), c.sendToGradebook);
router.post("/:id/start", students, c.startAttempt);

export default router;
