import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/scholarshipController.js";
import { createScholarshipSchema, updateScholarshipSchema, reasonSchema } from "../validators/scholarshipValidators.js";

const router = Router();
router.use(protect);

// Granting a concession is a decision for the school's leaders; finance staff and the leadership can see them all.
const award = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL);
const view = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ACCOUNTANT);

router.get("/summary", view, c.summary);
router.get("/student/:studentId", c.forStudent); // access is checked against the student
router.get("/", view, c.list);
router.post("/", award, validate(createScholarshipSchema), c.create);
router.patch("/:id", award, validate(updateScholarshipSchema), c.update);
router.post("/:id/apply", award, c.applyNow);
router.post("/:id/suspend", award, validate(reasonSchema), c.suspend);
router.post("/:id/reinstate", award, validate(reasonSchema), c.reinstate);
router.post("/:id/end", award, validate(reasonSchema), c.end);

export default router;
