import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { getDashboard } from "../controllers/dashboardController.js";

const router = Router();

// Any signed-in user; the controller returns only the blocks their role may see.
router.get("/", protect, getDashboard);

export default router;
