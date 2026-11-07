import { Router } from "express";
import { z } from "zod";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  getReportCard, updateReportCard, publishReportCard, downloadReportCardPdf, downloadTranscriptPdf, signReportCard, unsignReportCard, signWholeClass,
} from "../controllers/reportCardController.js";
import { updateReportCardSchema, publishReportCardSchema } from "../validators/reportCardValidators.js";

const signSchema = z.object({ academicYearId: z.string().min(1), termId: z.string().min(1), as: z.enum(["classTeacher", "principal"]) });
const router = Router();

// Ownership/role checks all happen inside the controllers (leadership: any
// student; class teacher: their own class; parent/student: only if published).
router.post("/sign-class", protect, validate(signSchema.extend({ classId: z.string().min(1) })), signWholeClass);
router.get("/:studentId", protect, getReportCard);
router.get("/:studentId/pdf", protect, downloadReportCardPdf);
router.get("/:studentId/transcript", protect, downloadTranscriptPdf);
router.post("/:studentId/sign", protect, validate(signSchema), signReportCard);
router.delete("/:studentId/sign", protect, validate(signSchema), unsignReportCard);
router.patch("/:studentId", protect, validate(updateReportCardSchema), updateReportCard);
router.patch("/:studentId/publish", protect, validate(publishReportCardSchema), publishReportCard);

export default router;
