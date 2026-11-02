import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/auditController.js";

const router = Router();
router.use(protect);

router.get("/mine", c.mine);
router.get("/", authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL), c.list);
router.get("/export.csv", authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN), c.exportCsv);

export default router;
