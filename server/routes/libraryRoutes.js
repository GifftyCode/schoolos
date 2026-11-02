import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import * as c from "../controllers/libraryController.js";
import { createBookSchema, updateBookSchema, addCopiesSchema, copyStatusSchema, issueSchema, returnSchema, resolveFineSchema, waiveFineSchema, settingsSchema } from "../validators/libraryValidators.js";

const router = Router();
const manage = authorize(ROLES.LIBRARIAN, ROLES.ADMIN, ROLES.SUPER_ADMIN);

router.use(protect);

// Anyone signed in can browse the catalogue and see their own library record.
router.get("/books", c.listBooks);
router.get("/books/:id", c.getBook);
router.post("/books/:id/reserve", c.reserve);
router.delete("/reservations/:id", c.cancelReservation);
router.get("/me", c.mine);
router.post("/loans/:id/renew", c.renew);
router.get("/children", authorize(ROLES.PARENT), c.children);

// The library desk.
router.post("/books", manage, validate(createBookSchema), c.createBook);
router.patch("/books/:id", manage, validate(updateBookSchema), c.updateBook);
router.delete("/books/:id", manage, c.removeBook);
router.post("/books/:id/copies", manage, validate(addCopiesSchema), c.addCopies);
router.patch("/copies/:id", manage, validate(copyStatusSchema), c.setCopyStatus);
router.get("/barcode/:code", manage, c.lookup);
router.get("/members", manage, c.members);
router.get("/loans", manage, c.listLoans);
router.post("/loans", manage, validate(issueSchema), c.issue);
router.post("/loans/:id/return", manage, validate(returnSchema), c.giveBack);
router.get("/fines", manage, c.listFines);
router.post("/fines/:id/pay", manage, validate(resolveFineSchema), c.payFine);
router.post("/fines/:id/waive", manage, validate(waiveFineSchema), c.waiveFine);
router.get("/stats", manage, c.stats);
router.get("/settings", manage, c.getSettings);
router.put("/settings", manage, validate(settingsSchema), c.putSettings);

export default router;
