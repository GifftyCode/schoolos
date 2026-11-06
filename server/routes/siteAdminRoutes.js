import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { uploadPhotos } from "../middleware/upload.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/siteAdminController.js";
import * as v from "../validators/siteValidators.js";

const router = Router();
const editors = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);
const enquiryHandlers = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER);

router.use(protect);
router.get("/content", editors, c.getContent);
router.put("/content", editors, validate(v.contentSchema), c.saveContent);
router.get("/news", editors, c.listNews);
router.post("/news", editors, validate(v.newsSchema), c.createNews);
router.patch("/news/:id", editors, validate(v.newsUpdateSchema), c.updateNews);
router.delete("/news/:id", editors, c.deleteNews);
router.get("/images", editors, c.listImages);
router.post("/images", editors, uploadPhotos, c.uploadImage);
router.patch("/images/:id", editors, validate(v.imageUpdateSchema), c.updateImage);
router.delete("/images/:id", editors, c.deleteImage);
router.put("/hero-image", editors, validate(v.heroSchema), c.setHero);
router.get("/enquiries", enquiryHandlers, c.listEnquiries);
router.patch("/enquiries/:id", enquiryHandlers, validate(v.enquiryUpdateSchema), c.updateEnquiry);

export default router;
