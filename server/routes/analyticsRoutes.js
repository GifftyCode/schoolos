import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { ANALYTICS_FINANCE } from "../services/analytics.js";
import { get } from "../controllers/analyticsController.js";

const router = Router();
router.use(protect);
// School leaders see everything; the accountant sees the money.
router.get("/", authorize(...ANALYTICS_FINANCE), get);
export default router;
