import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { getReportCard, updateReportCard, publishReportCard } from "../controllers/reportCardController.js";
import { updateReportCardSchema, publishReportCardSchema } from "../validators/reportCardValidators.js";

const router = Router();

// Ownership/role checks all happen inside the controllers (leadership: any
// student; class teacher: their own class; parent/student: only if published).
router.get("/:studentId", protect, getReportCard);
router.patch("/:studentId", protect, validate(updateReportCardSchema), updateReportCard);
router.patch("/:studentId/publish", protect, validate(publishReportCardSchema), publishReportCard);

export default router;
