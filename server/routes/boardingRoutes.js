import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import { BOARDING_MANAGERS } from "../services/boarding.js";
import * as c from "../controllers/boardingController.js";
import * as v from "../validators/boardingValidators.js";

const router = Router();
const managers = authorize(...BOARDING_MANAGERS);
const staff = authorize(...STAFF_ROLES); // house-level access is checked per house inside
const family = authorize(ROLES.PARENT);

router.use(protect);

// Families.
router.get("/me", family, c.mine);

// Parents request exeats for their own children; house parents and managers can too (on a family's behalf).
router.post("/exeats", authorize(ROLES.PARENT, ...STAFF_ROLES), validate(v.exeatSchema), c.createExeat);
router.get("/exeats", authorize(ROLES.PARENT, ...STAFF_ROLES), c.listExeats);
router.post("/exeats/:id/cancel", authorize(ROLES.PARENT, ...STAFF_ROLES), c.cancel);

// Running a house: managers, or the house's own parents.
router.get("/overview", staff, c.overview);
router.get("/houses", staff, c.listHouses);
router.get("/houses/:id", staff, c.getHouse);
router.get("/houses/:id/rolls", staff, c.houseRolls);
router.post("/houses/:id/rolls", staff, validate(v.startRollSchema), c.beginRoll);
router.get("/rolls/:id", staff, c.getRoll);
router.post("/rolls/:id/mark", staff, validate(v.markRollSchema), c.mark);
router.post("/rolls/:id/complete", staff, validate(v.completeRollSchema), c.finishRoll);
router.post("/exeats/:id/decision", staff, validate(v.decisionSchema), c.decide);
router.post("/exeats/:id/out", staff, validate(v.outSchema), c.out);
router.post("/exeats/:id/in", staff, c.back);
router.get("/houses/:id/visitors", staff, c.listVisitors);
router.post("/houses/:id/visitors", staff, validate(v.visitorSchema), c.addVisitor);
router.post("/visitors/:id/leave", staff, c.visitorLeaves);

// Whole-school set-up: managers only.
router.post("/houses", managers, validate(v.createHouseSchema), c.createHouse);
router.patch("/houses/:id", managers, validate(v.updateHouseSchema), c.updateHouse);
router.post("/houses/:id/rooms", managers, validate(v.addRoomsSchema), c.addRooms);
router.patch("/rooms/:id", managers, validate(v.updateRoomSchema), c.updateRoom);
router.delete("/rooms/:id", managers, c.removeRoom);
router.get("/students", managers, c.findStudents);
router.post("/allocations", managers, validate(v.allocateSchema), c.allocate);
router.post("/allocations/:id/move", managers, validate(v.moveSchema), c.move);
router.delete("/allocations/:id", managers, validate(v.endBedSchema), c.endAllocation);

export default router;
