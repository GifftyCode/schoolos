import { Router } from "express";
import { verify } from "../controllers/verifyController.js";

const router = Router();
router.get("/:code", verify); // public by design; see tests/security.test.js

export default router;
