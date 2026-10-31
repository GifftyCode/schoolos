import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  listNotifications, unreadCount, markRead, markAllRead, getPreferences, updatePreferences,
} from "../controllers/notificationController.js";
import { updatePreferencesSchema } from "../validators/notificationValidators.js";

const router = Router();

// Everything here is scoped to the signed-in user inside the controllers.
router.get("/", protect, listNotifications);
router.get("/unread-count", protect, unreadCount);
router.post("/read-all", protect, markAllRead);
router.get("/preferences", protect, getPreferences);
router.patch("/preferences", protect, validate(updatePreferencesSchema), updatePreferences);
router.post("/:id/read", protect, markRead);

export default router;
