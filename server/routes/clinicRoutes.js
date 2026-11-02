import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/clinicController.js";
import { visitSchema, editVisitSchema, stockSchema, updateStockSchema, adjustSchema, immunisationSchema } from "../validators/clinicValidators.js";

const router = Router();
// Medical records: the school nurse and administrators only. Principals and teachers see a child's health basics on the
// student profile, not clinic notes; parents see their own children's visits below.
const clinic = authorize(ROLES.NURSE, ROLES.ADMIN, ROLES.SUPER_ADMIN);

router.use(protect);
router.get("/me", authorize(ROLES.PARENT), c.mine);

router.use(clinic);
router.get("/students", c.findStudents);
router.get("/students/:id", c.studentSummary);
router.post("/students/:id/immunisations", validate(immunisationSchema), c.addImmunisation);
router.delete("/immunisations/:id", c.removeImmunisation);

router.get("/visits", c.listVisits);
router.post("/visits", validate(visitSchema), c.createVisit);
router.patch("/visits/:id", validate(editVisitSchema), c.editVisit);
router.post("/visits/:id/notify", c.notifyVisit);

router.get("/stock", c.listStock);
router.post("/stock", validate(stockSchema), c.createStock);
router.patch("/stock/:id", validate(updateStockSchema), c.updateStock);
router.post("/stock/:id/adjust", validate(adjustSchema), c.adjustStock);

router.get("/stats", c.stats);

export default router;
