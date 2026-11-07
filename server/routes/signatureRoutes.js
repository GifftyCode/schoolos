import { Router } from "express";
import { z } from "zod";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { SIGNERS } from "../services/reportSigning.js";
import { mine, myImage, save, remove } from "../controllers/signatureController.js";

const router = Router();
router.use(protect, authorize(...SIGNERS));
router.get("/me", mine);
router.get("/me/image", myImage);
router.put("/me", validate(z.object({ image: z.string().min(40).max(300_000) })), save);
router.delete("/me", remove);

export default router;
