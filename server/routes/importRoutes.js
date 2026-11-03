import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { uploadCsv } from "../middleware/upload.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/importController.js";

const router = Router();
// Same people who may add one at a time may add many.
const WHO = {
  students: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER],
  staff: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HR_MANAGER],
};
const allowed = (req, res, next) => {
  const roles = WHO[req.params.kind];
  if (!roles) return next(ApiError.notFound("Unknown import type"));
  return authorize(...roles)(req, res, next);
};

router.use(protect);
router.get("/:kind/template.csv", allowed, c.template);
router.post("/:kind/preview", allowed, uploadCsv, c.previewImport);
router.post("/:kind/commit", allowed, uploadCsv, c.commitImport);

export default router;
