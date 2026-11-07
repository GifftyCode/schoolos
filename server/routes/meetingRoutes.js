import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { HOSTS } from "../services/meetings.js";
import { mine, create, cancel, available, bookSlot, unbookSlot } from "../controllers/meetingController.js";
import { createSessionSchema, bookSchema, unbookSchema } from "../validators/meetingValidators.js";

const router = Router();
router.use(protect);

// Teachers and leaders offer sessions; parents book a slot for their own child.
router.get("/mine", authorize(...HOSTS), mine);
router.post("/", authorize(...HOSTS), validate(createSessionSchema), create);
router.post("/:id/cancel", authorize(...HOSTS), cancel);
router.get("/available", authorize(ROLES.PARENT), available);
router.post("/:id/book", authorize(ROLES.PARENT), validate(bookSchema), bookSlot);
router.post("/:id/unbook", authorize(ROLES.PARENT, ...HOSTS), validate(unbookSchema), unbookSlot);

export default router;
