import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { listSittings, createSitting, updateSitting, deleteSitting, getFree } from "../controllers/examController.js";
import { createSittingSchema, updateSittingSchema } from "../validators/examValidators.js";

const router = Router();
const canSee = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PARENT, ROLES.STUDENT
);
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

router.get("/sittings", protect, canSee, listSittings); // scoped to the viewer inside
router.post("/sittings", protect, canManage, validate(createSittingSchema), createSitting);
router.patch("/sittings/:id", protect, canManage, validate(updateSittingSchema), updateSitting);
router.delete("/sittings/:id", protect, canManage, deleteSitting);
router.get("/free", protect, canManage, getFree);

export default router;
