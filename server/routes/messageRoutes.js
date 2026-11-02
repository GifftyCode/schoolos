import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import { contacts, unreadCount, listConversations, start, thread, send, markRead } from "../controllers/messageController.js";
import { startConversationSchema, sendMessageSchema } from "../validators/messageValidators.js";

const router = Router();
// Students don't use messaging; everyone else here is checked against the student relationship in the service.
const canMessage = authorize(ROLES.PARENT, ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

router.use(protect, canMessage);
router.get("/contacts", contacts);
router.get("/unread-count", unreadCount);
router.get("/conversations", listConversations);
router.post("/conversations", validate(startConversationSchema), start);
router.get("/conversations/:id", thread);
router.post("/conversations/:id/messages", validate(sendMessageSchema), send);
router.post("/conversations/:id/read", markRead);

export default router;
