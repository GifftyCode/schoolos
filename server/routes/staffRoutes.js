import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createStaff, listStaff, getStaff, updateStaff, deactivateStaff,
} from "../controllers/staffController.js";
import { createStaffSchema, updateStaffSchema } from "../validators/staffValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HR_MANAGER);

router.post("/", protect, canManage, validate(createStaffSchema), createStaff);
router.get("/", protect, canManage, listStaff);
router.get("/:id", protect, canManage, getStaff);
router.patch("/:id", protect, canManage, validate(updateStaffSchema), updateStaff);
router.patch("/:id/deactivate", protect, canManage, deactivateStaff);

export default router;
