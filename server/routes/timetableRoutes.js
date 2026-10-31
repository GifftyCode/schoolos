import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  listSlots, createSlot, updateSlot, deleteSlot,
  listRooms, createRoom, updateRoom,
  listEntries, createEntry, updateEntry, deleteEntry, copyTerm, listClashes,
  getWeek, createSubstitution, listSubstitutions, deleteSubstitution, getFree,
} from "../controllers/timetableController.js";
import {
  createSlotSchema, updateSlotSchema, createRoomSchema, updateRoomSchema,
  createEntrySchema, updateEntrySchema, copyTermSchema, createSubstitutionSchema,
} from "../validators/timetableValidators.js";

const router = Router();
const canManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL);

// Reference data every signed-in user needs to render a timetable.
router.get("/slots", protect, listSlots);
router.get("/rooms", protect, listRooms);

// Viewing: scoping (own class / own children / own timetable) is enforced in the controller.
router.get("/week", protect, getWeek);

// Everything below changes or inspects the master timetable: leadership only.
router.post("/slots", protect, canManage, validate(createSlotSchema), createSlot);
router.patch("/slots/:id", protect, canManage, validate(updateSlotSchema), updateSlot);
router.delete("/slots/:id", protect, canManage, deleteSlot);

router.post("/rooms", protect, canManage, validate(createRoomSchema), createRoom);
router.patch("/rooms/:id", protect, canManage, validate(updateRoomSchema), updateRoom);

router.get("/entries", protect, canManage, listEntries);
router.post("/entries", protect, canManage, validate(createEntrySchema), createEntry);
router.post("/entries/copy", protect, canManage, validate(copyTermSchema), copyTerm);
router.patch("/entries/:id", protect, canManage, validate(updateEntrySchema), updateEntry);
router.delete("/entries/:id", protect, canManage, deleteEntry);
router.get("/clashes", protect, canManage, listClashes);
router.get("/free", protect, canManage, getFree);

router.get("/substitutions", protect, canManage, listSubstitutions);
router.post("/substitutions", protect, canManage, validate(createSubstitutionSchema), createSubstitution);
router.delete("/substitutions/:id", protect, canManage, deleteSubstitution);

export default router;
