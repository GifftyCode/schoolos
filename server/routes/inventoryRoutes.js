import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import * as c from "../controllers/inventoryController.js";
import * as v from "../validators/inventoryValidators.js";

const router = Router();
const manage = authorize(ROLES.STOREKEEPER, ROLES.ADMIN, ROLES.SUPER_ADMIN);
const staff = authorize(...STAFF_ROLES);

router.use(protect);

// Any member of staff: ask the stores for supplies, and follow their own requests.
router.get("/catalogue", staff, c.catalogue);
router.post("/requisitions", staff, validate(v.requisitionSchema), c.requestSupplies);
router.get("/requisitions", staff, c.listRequisitions); // the "all" scope is checked inside
router.post("/requisitions/:id/cancel", staff, c.cancelRequisition);

// The stores.
router.use(manage);
router.get("/overview", c.overview);
router.post("/requisitions/:id/decision", validate(v.decisionSchema), c.decide);

router.get("/items", c.listItems);
router.get("/items.csv", c.itemsCsv);
router.post("/items", validate(v.createItemSchema), c.createItem);
router.get("/items/:id", c.getItem);
router.patch("/items/:id", validate(v.updateItemSchema), c.updateItem);
router.post("/items/:id/receive", validate(v.receiveSchema), c.receive);
router.post("/items/:id/issue", validate(v.issueSchema), c.issue);
router.post("/items/:id/return", validate(v.returnSchema), c.giveBack);
router.post("/items/:id/adjust", validate(v.adjustSchema), c.adjust);
router.get("/movements", c.listMovements);

router.get("/assets", c.listAssets);
router.get("/assets.csv", c.assetsCsv);
router.post("/assets", validate(v.createAssetSchema), c.createAsset);
router.get("/assets/:id", c.getAsset);
router.patch("/assets/:id", validate(v.updateAssetSchema), c.updateAsset);
router.post("/assets/:id/assign", validate(v.assignSchema), c.assign);
router.post("/assets/:id/status", validate(v.statusSchema), c.setStatus);
router.post("/assets/:id/maintenance", validate(v.maintenanceSchema), c.maintenance);

router.get("/suppliers", c.listSuppliers);
router.post("/suppliers", validate(v.supplierSchema), c.createSupplier);
router.patch("/suppliers/:id", validate(v.updateSupplierSchema), c.updateSupplier);
router.get("/people", c.people);

export default router;
