import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  listAnnouncements, getAnnouncement, audiencePreview, createAnnouncement, updateAnnouncement, publish, archive, removeDraft,
} from "../controllers/announcementController.js";
import { createAnnouncementSchema, updateAnnouncementSchema, audiencePreviewSchema } from "../validators/announcementValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

router.get("/", protect, listAnnouncements); // what you may see is decided inside
router.post("/audience-preview", protect, canManage, validate(audiencePreviewSchema), audiencePreview);
router.post("/", protect, canManage, validate(createAnnouncementSchema), createAnnouncement);
router.get("/:id", protect, getAnnouncement);
router.patch("/:id", protect, canManage, validate(updateAnnouncementSchema), updateAnnouncement);
router.post("/:id/publish", protect, canManage, publish);
router.post("/:id/archive", protect, canManage, archive);
router.delete("/:id", protect, canManage, removeDraft);

export default router;
