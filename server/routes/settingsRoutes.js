import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  getSettings,
  getRegion,
  updateSettings,
  updateGradingBands,
  createAcademicYear,
  setCurrentAcademicYear,
  addTerm,
} from "../controllers/settingsController.js";
import {
  updateSettingsSchema,
  updateGradingBandsSchema,
  createAcademicYearSchema,
  createTermSchema,
} from "../validators/settingsValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN);

router.get("/region", getRegion); // public: it only says how the school writes dates, money and phone numbers
router.get("/", protect, getSettings);
router.patch("/", protect, canManage, validate(updateSettingsSchema), updateSettings);
router.patch(
  "/grading-bands",
  protect,
  canManage,
  validate(updateGradingBandsSchema),
  updateGradingBands
);

router.post(
  "/academic-years",
  protect,
  canManage,
  validate(createAcademicYearSchema),
  createAcademicYear
);
router.patch("/academic-years/:yearId/activate", protect, canManage, setCurrentAcademicYear);
router.post(
  "/academic-years/:yearId/terms",
  protect,
  canManage,
  validate(createTermSchema),
  addTerm
);

export default router;
