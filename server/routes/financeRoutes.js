import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ROLES } from "../utils/roles.js";
import {
  createFeeStructure, listFeeStructures, getFeeStructure, updateFeeStructure,
} from "../controllers/feeStructureController.js";
import {
  createInvoice, generateBulkInvoices, listInvoices, getInvoice,
  recordPayment, cancelInvoice, listStudentPayments, getReceipt,
} from "../controllers/invoiceController.js";
import { getFinanceSummary } from "../controllers/financeSummaryController.js";
import {
  createFeeStructureSchema, updateFeeStructureSchema, createInvoiceSchema,
  generateBulkInvoicesSchema, recordPaymentSchema,
} from "../validators/financeValidators.js";

const router = Router();

const financeManage = authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT);
const financeView = authorize(
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL
);

router.get("/summary", protect, financeView, getFinanceSummary);

router.get("/fee-structures", protect, financeView, listFeeStructures);
router.post("/fee-structures", protect, financeManage, validate(createFeeStructureSchema), createFeeStructure);
router.get("/fee-structures/:id", protect, financeView, getFeeStructure);
router.patch("/fee-structures/:id", protect, financeManage, validate(updateFeeStructureSchema), updateFeeStructure);

router.post("/invoices/bulk", protect, financeManage, validate(generateBulkInvoicesSchema), generateBulkInvoices);
router.get("/invoices", protect, listInvoices);
router.post("/invoices", protect, financeManage, validate(createInvoiceSchema), createInvoice);
router.get("/invoices/:id", protect, getInvoice);
router.patch("/invoices/:id/cancel", protect, financeManage, cancelInvoice);
router.post("/invoices/:id/payments", protect, financeManage, validate(recordPaymentSchema), recordPayment);

router.get("/payments/student/:studentId", protect, listStudentPayments);
router.get("/payments/:id/receipt", protect, getReceipt);

export default router;
