import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { PRIVACY_ADMINS } from "../services/privacy.js";
import * as c from "../controllers/privacyController.js";
import * as v from "../validators/privacyValidators.js";

const router = Router();
router.use(protect);

router.get("/options", c.options);
// Export: yourself ("me"), your own child, or anyone (privacy admins). Checked in the service.
router.get("/export/:userId", c.exportFor);
router.get("/people", authorize(...PRIVACY_ADMINS), c.people);

router.get("/requests", c.list);
router.post("/requests", validate(v.openSchema), c.open);
router.post("/requests/:id/decision", authorize(...PRIVACY_ADMINS), validate(v.decisionSchema), c.decide);
router.post("/requests/:id/cancel", c.cancel);

export default router;
