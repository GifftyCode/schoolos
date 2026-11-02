import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import * as c from "../controllers/payrollController.js";
import { createRunSchema, compensationSchema, profileSchema, adjustmentsSchema, paidSchema, settingsSchema } from "../validators/payrollValidators.js";

const router = Router();

// Salaries are among the most sensitive data in the school: principals and teachers don't get them either.
const prepare = authorize(ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN); // set pay, start and adjust payroll
const approvers = authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN); // approve, change the statutory rates
const payers = authorize(ROLES.ACCOUNTANT, ROLES.ADMIN, ROLES.SUPER_ADMIN); // mark paid
const viewRuns = authorize(ROLES.HR_MANAGER, ROLES.ACCOUNTANT, ROLES.ADMIN, ROLES.SUPER_ADMIN);

router.use(protect);

// Anyone on staff: their own payslips.
router.get("/me/payslips", authorize(...STAFF_ROLES), c.myPayslips);
router.get("/me/payslips/:period.pdf", authorize(...STAFF_ROLES), c.myPayslipPdf);

router.get("/settings", viewRuns, c.getSettings);
router.put("/settings", approvers, validate(settingsSchema), c.updateSettings);

router.get("/staff", prepare, c.listStaffPay);
router.get("/staff/:id", prepare, c.getStaffPay);
router.post("/staff/:id/compensation", prepare, validate(compensationSchema), c.setCompensation);
router.put("/staff/:id/profile", prepare, validate(profileSchema), c.setProfile);

router.get("/runs", viewRuns, c.listRuns);
router.post("/runs", prepare, validate(createRunSchema), c.create);
router.get("/runs/:id", viewRuns, c.getRun);
router.post("/runs/:id/recalculate", prepare, c.recalc);
router.put("/runs/:id/lines/:staffId/adjustments", prepare, validate(adjustmentsSchema), c.adjust);
router.post("/runs/:id/approve", approvers, c.approveRun);
router.post("/runs/:id/paid", payers, validate(paidSchema), c.paid);
router.delete("/runs/:id", prepare, c.removeRun);
router.get("/runs/:id/bank.csv", viewRuns, c.bankFile);
router.get("/runs/:id/payslips/:staffId.pdf", viewRuns, c.payslipPdf);

export default router;
