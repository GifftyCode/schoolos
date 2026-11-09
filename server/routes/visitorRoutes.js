import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { GATE_ROLES, HOST_ROLES } from "../services/visitors.js";
import * as c from "../controllers/visitorController.js";
import { expectSchema, checkInSchema, denySchema, purgeSchema } from "../validators/visitorValidators.js";

const router = Router();
router.use(protect);

const gate = authorize(...GATE_ROLES);
const staff = authorize(...HOST_ROLES);

// The gate runs the desk; any member of staff can tell the gate to expect someone and see their own visitors.
router.get("/desk", gate, c.desk);
router.get("/hosts", gate, c.hosts);
router.get("/students", gate, c.findStudents);
router.get("/collectors/:studentId", gate, c.collectors);
router.get("/mine", staff, c.mine);
router.get("/", gate, c.log);
router.post("/expect", staff, validate(expectSchema), c.expect);
router.post("/check-in", gate, validate(checkInSchema), c.signIn);
router.post("/:id/check-out", gate, c.signOut);
router.post("/:id/deny", gate, validate(denySchema), c.turnAway);
router.post("/:id/cancel", staff, c.cancel);
router.post("/purge", authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), validate(purgeSchema), c.purge);

export default router;
