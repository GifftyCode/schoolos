import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/transportController.js";
import { createVehicleSchema, updateVehicleSchema, createStaffSchema, updateStaffSchema, createRouteSchema, updateRouteSchema, assignSchema, startTripSchema, markSchema, completeSchema, noticeSchema } from "../validators/transportValidators.js";

const router = Router();
const manage = authorize(ROLES.TRANSPORT_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN);

router.use(protect);

// Families: their children's seat, today's journey and recent trips.
router.get("/me", authorize(ROLES.PARENT, ROLES.STUDENT), c.mine);

router.use(manage);
router.get("/overview", c.overview);
router.get("/compliance", c.compliance);

router.get("/vehicles", c.listVehicles);
router.post("/vehicles", validate(createVehicleSchema), c.createVehicle);
router.patch("/vehicles/:id", validate(updateVehicleSchema), c.updateVehicle);
router.get("/staff", c.listStaff);
router.post("/staff", validate(createStaffSchema), c.createStaff);
router.patch("/staff/:id", validate(updateStaffSchema), c.updateStaff);

router.get("/routes", c.listRoutes);
router.post("/routes", validate(createRouteSchema), c.createRoute);
router.get("/routes/:id", c.getRoute);
router.patch("/routes/:id", validate(updateRouteSchema), c.updateRoute);
router.post("/routes/:id/notice", validate(noticeSchema), c.noticeRoute);
router.get("/routes/:id/manifest.pdf", c.manifest);
router.get("/routes/:id/trips", c.routeTrips);
router.post("/routes/:id/trips", validate(startTripSchema), c.start);

router.get("/students", c.assignable);
router.post("/assignments", validate(assignSchema), c.assign);
router.delete("/assignments/:id", c.endSeat);

router.get("/trips/:id", c.getTrip);
router.post("/trips/:id/mark", validate(markSchema), c.mark);
router.post("/trips/:id/complete", validate(completeSchema), c.complete);

export default router;
