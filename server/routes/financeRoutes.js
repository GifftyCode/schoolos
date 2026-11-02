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
import { paymentOptions, payOnline, verifyOnline, listOnline, resolve } from "../controllers/onlinePaymentController.js";
import { receiptPdf, statementPdf } from "../controllers/financeDocumentsController.js";
import { getFinanceSummary } from "../controllers/financeSummaryController.js";
import {
  createFeeStructureSchema, updateFeeStructureSchema, createInvoiceSchema,
  generateBulkInvoicesSchema, recordPaymentSchema, payOnlineSchema,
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

router.get("/payment-options", protect, paymentOptions);
router.post("/invoices/:id/pay-online", protect, validate(payOnlineSchema), payOnline);
router.get("/online-payments", protect, financeView, listOnline);
router.get("/online-payments/:reference/verify", protect, verifyOnline);
router.post("/online-payments/:id/resolve", protect, financeManage, resolve);

router.get("/payments/student/:studentId", protect, listStudentPayments);
router.get("/payments/:id/receipt", protect, getReceipt);
router.get("/payments/:id/receipt.pdf", protect, receiptPdf);
router.get("/statement/:studentId.pdf", protect, statementPdf);

export default router;
