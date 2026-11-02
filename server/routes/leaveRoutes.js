import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import { APPROVER_ROLES } from "../services/leave.js";
import { types, balance, list, create, decision, cancelRequest, away, getPolicy, setPolicy } from "../controllers/leaveController.js";
import { requestLeaveSchema, decisionSchema, cancelSchema, policySchema } from "../validators/leaveValidators.js";

const router = Router();
const staffOnly = authorize(...STAFF_ROLES);
const approvers = authorize(...APPROVER_ROLES);
const policyEditors = authorize(ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN);

router.use(protect, staffOnly);
router.get("/types", types);
router.get("/balance", balance);
router.get("/requests", list); // "all" scope is checked inside
router.post("/requests", validate(requestLeaveSchema), create);
router.post("/requests/:id/decision", approvers, validate(decisionSchema), decision);
router.post("/requests/:id/cancel", validate(cancelSchema), cancelRequest);
router.get("/away", approvers, away);
router.get("/policy", getPolicy);
router.put("/policy", policyEditors, validate(policySchema), setPolicy);

export default router;
