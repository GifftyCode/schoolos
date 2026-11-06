import { Router } from "express";
import { protect } from "../middleware/auth.js";
import * as c from "../controllers/reportController.js";

const router = Router();
router.use(protect);
router.get("/", c.list);
router.get("/:id.csv", c.download); // who may download which report is checked per report, in the controller
export default router;
