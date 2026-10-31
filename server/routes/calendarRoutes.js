import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  listEvents, createEvent, updateEvent, deleteEvent, getFeedLink, rotateFeedLink, serveFeed,
} from "../controllers/calendarController.js";
import { createEventSchema, updateEventSchema } from "../validators/calendarValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

// Public by design: calendar apps can't send auth headers, so the secret token in the URL is the credential.
router.get("/feed/:token.ics", serveFeed);

router.get("/events", protect, listEvents); // audience filtering happens inside
router.post("/events", protect, canManage, validate(createEventSchema), createEvent);
router.patch("/events/:id", protect, canManage, validate(updateEventSchema), updateEvent);
router.delete("/events/:id", protect, canManage, deleteEvent);

router.get("/feed-link", protect, getFeedLink);
router.post("/feed-link/rotate", protect, rotateFeedLink);

export default router;
