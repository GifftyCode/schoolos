import { emit } from "../utils/domainEvents.js";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import FeeStructure from "../models/FeeStructure.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { getNextSequence } from "../models/Counter.js";
import { computeInvoiceStatus, withComputedStatus } from "../utils/financeHelpers.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";
import { applyOnIssue } from "../services/scholarships.js";

const FINANCE_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT];
const FINANCE_VIEW_ROLES = [...FINANCE_ROLES, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

async function buildInvoiceItemsFromStructure(feeStructureId) {
  const structure = await FeeStructure.findById(feeStructureId);
  if (!structure) throw ApiError.notFound("Fee structure not found");
  return {
    items: structure.items.map((i) => ({ name: i.name, category: i.category, amount: i.amount })),
    academicYearId: structure.academicYearId,
    academicYearLabel: structure.academicYearLabel,
    termId: structure.termId,
    termLabel: structure.termLabel,
    feeStructureId: structure._id,
  };
}

async function createOneInvoice({ studentId, feeStructureId, items, academicYearId, academicYearLabel, termId, termLabel, discountAmount = 0, discountReason, dueDate, userId }) {
  const totalAmount = Math.max(items.reduce((sum, i) => sum + i.amount, 0) - discountAmount, 0);
  const seq = await getNextSequence("invoice");
  const invoiceNumber = `INV-${String(seq).padStart(4, "0")}`;

  const invoice = await Invoice.create({
    invoiceNumber, student: studentId, feeStructure: feeStructureId || null,
    academicYearId, academicYearLabel, termId, termLabel,
    items, discountAmount, discountReason, totalAmount, dueDate, createdBy: userId,
  });
  // Any scholarship the student holds for this term comes off automatically (quietly: the parent's "new invoice" notice shows the final amount).
  return (await applyOnIssue(invoice, { _id: userId })) > 0 ? Invoice.findById(invoice._id) : invoice;
}

export const createInvoice = asyncHandler(async (req, res) => {
  const { studentId, feeStructureId, academicYearId, termId, items, discountAmount, discountReason, dueDate } = req.body;

  const student = await Student.exists({ _id: studentId });
  if (!student) throw ApiError.notFound("Student not found");

  let finalItems = items;
  let yearId = academicYearId, yearLabel, tId = termId, tLabel;

  if (feeStructureId) {
    const fromStructure = await buildInvoiceItemsFromStructure(feeStructureId);
    finalItems = fromStructure.items;
    yearId = fromStructure.academicYearId;
    yearLabel = fromStructure.academicYearLabel;
    tId = fromStructure.termId;
    tLabel = fromStructure.termLabel;
  } else {
    const settings = await SchoolSettings.getSettings();
    const year = settings.academicYears.id(academicYearId);
    if (!year) throw ApiError.badRequest("Academic year not found");
    const term = year.terms.id(termId);
    if (!term) throw ApiError.badRequest("Term not found");
    yearLabel = year.label;
    tLabel = term.name;
  }

  const invoice = await createOneInvoice({
    studentId, feeStructureId, items: finalItems,
    academicYearId: yearId, academicYearLabel: yearLabel, termId: tId, termLabel: tLabel,
    discountAmount, discountReason, dueDate, userId: req.user._id,
  });

  await emit("invoice.issued", { invoiceId: invoice._id });
  res.status(201).json({ success: true, message: "Invoice created", data: { invoice: withComputedStatus(invoice.toObject()) } });
});

export const generateBulkInvoices = asyncHandler(async (req, res) => {
  const { feeStructureId, studentIds, dueDate, discountAmount, discountReason } = req.body;

  const fromStructure = await buildInvoiceItemsFromStructure(feeStructureId);

  const validStudents = await Student.find({ _id: { $in: studentIds } }).distinct("_id");
  const validSet = new Set(validStudents.map((id) => id.toString()));

  const existing = await Invoice.find({ feeStructure: feeStructureId, student: { $in: studentIds } }).distinct("student");
  const alreadyInvoiced = new Set(existing.map((id) => id.toString()));

  const created = [];
  const skipped = [];
  for (const studentId of studentIds) {
    if (!validSet.has(studentId)) { skipped.push({ studentId, reason: "Student not found" }); continue; }
    if (alreadyInvoiced.has(studentId)) { skipped.push({ studentId, reason: "Already invoiced from this fee structure" }); continue; }

    const invoice = await createOneInvoice({
      studentId, feeStructureId, items: fromStructure.items,
      academicYearId: fromStructure.academicYearId, academicYearLabel: fromStructure.academicYearLabel,
      termId: fromStructure.termId, termLabel: fromStructure.termLabel,
      discountAmount, discountReason, dueDate, userId: req.user._id,
    });
    created.push(invoice);
  }

  for (const inv of created) await emit("invoice.issued", { invoiceId: inv._id });
  res.status(201).json({
    success: true,
    message: `${created.length} invoice(s) created${skipped.length ? `, ${skipped.length} skipped` : ""}`,
    data: { created: created.length, skipped },
  });
});

export const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { studentId, status, academicYearId, termId, search } = req.query;

  const filter = {};
  if (FINANCE_VIEW_ROLES.includes(req.user.role)) {
    if (studentId) filter.student = studentId;
  } else if (req.user.role === ROLES.PARENT) {
    if (!studentId) throw ApiError.badRequest("studentId is required");
    const student = await Student.findById(studentId).populate("guardians.parent", "_id");
    if (!student) throw ApiError.notFound("Student not found");
    await assertCanViewStudent(req.user, student);
    filter.student = studentId;
  } else {
    throw ApiError.forbidden();
  }

  if (academicYearId) filter.academicYearId = academicYearId;
  if (termId) filter.termId = termId;
  if (search) filter.invoiceNumber = { $regex: search, $options: "i" };

  const [rawItems, total] = await Promise.all([
    Invoice.find(filter)
      .populate({ path: "student", populate: { path: "user", select: "firstName lastName" } })
      .sort({ createdAt: -1 }).skip(skip).limit(limit),
    Invoice.countDocuments(filter),
  ]);

  let items = rawItems.map((inv) => withComputedStatus(inv.toObject()));
  if (status) items = items.filter((inv) => inv.status === status);

  res.json({ success: true, data: paginatedResponse({ items, total: status ? items.length : total, page, limit }) });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id)
    .populate({ path: "student", populate: { path: "user", select: "firstName lastName" } })
    .populate("adjustments.by", "firstName lastName");
  if (!invoice) throw ApiError.notFound("Invoice not found");

  if (!FINANCE_VIEW_ROLES.includes(req.user.role)) {
    if (req.user.role !== ROLES.PARENT) throw ApiError.forbidden();
    await Invoice.populate(invoice, { path: "student.guardians.parent", select: "_id" });
    await assertCanViewStudent(req.user, invoice.student);
  }

  const payments = await Payment.find({ invoice: invoice._id }).sort({ paidAt: -1 });
  res.json({ success: true, data: { invoice: withComputedStatus(invoice.toObject()), payments } });
});

export const recordPayment = asyncHandler(async (req, res) => {
  if (!FINANCE_ROLES.includes(req.user.role)) throw ApiError.forbidden();

  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound("Invoice not found");

  const currentStatus = computeInvoiceStatus(invoice.toObject());
  if (currentStatus === "cancelled") throw ApiError.badRequest("This invoice has been cancelled");
  if (currentStatus === "paid") throw ApiError.badRequest("This invoice is already fully paid");

  const { amount, method, reference, notes, paidAt } = req.body;
  const balance = invoice.totalAmount - invoice.amountPaid;
  if (amount > balance + 0.004) {
    throw ApiError.badRequest(`Amount exceeds the outstanding balance of ${balance.toFixed(2)}`);
  }

  const seq = await getNextSequence("receipt");
  const receiptNumber = `RCT-${String(seq).padStart(4, "0")}`;

  const payment = await Payment.create({
    receiptNumber, invoice: invoice._id, student: invoice.student,
    amount, method, reference, notes, paidAt, recordedBy: req.user._id,
  });

  invoice.amountPaid = Math.round((invoice.amountPaid + amount) * 100) / 100;
  invoice.status = computeInvoiceStatus(invoice.toObject());
  await invoice.save();

  await emit("payment.recorded", { paymentId: payment._id });
  res.status(201).json({
    success: true,
    message: "Payment recorded",
    data: { payment, invoice: withComputedStatus(invoice.toObject()) },
  });
});

export const cancelInvoice = asyncHandler(async (req, res) => {
  if (!FINANCE_ROLES.includes(req.user.role)) throw ApiError.forbidden();

  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw ApiError.notFound("Invoice not found");
  if (invoice.amountPaid > 0) {
    throw ApiError.badRequest("Cannot cancel an invoice that has payments recorded against it");
  }

  invoice.status = "cancelled";
  await invoice.save();

  res.json({ success: true, message: "Invoice cancelled", data: { invoice: withComputedStatus(invoice.toObject()) } });
});

export const listStudentPayments = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId).populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");

  if (!FINANCE_VIEW_ROLES.includes(req.user.role)) {
    await assertCanViewStudent(req.user, student);
  }

  const payments = await Payment.find({ student: student._id })
    .populate("invoice", "invoiceNumber")
    .sort({ paidAt: -1 });

  res.json({ success: true, data: { payments } });
});

export const getReceipt = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id)
    .populate({ path: "invoice" })
    .populate({ path: "student", populate: { path: "user", select: "firstName lastName" } })
    .populate("recordedBy", "firstName lastName");
  if (!payment) throw ApiError.notFound("Payment not found");

  if (!FINANCE_VIEW_ROLES.includes(req.user.role)) {
    const student = await Student.findById(payment.student._id).populate("guardians.parent", "_id");
    await assertCanViewStudent(req.user, student);
  }

  const settings = await SchoolSettings.getSettings();
  res.json({
    success: true,
    data: {
      payment,
      school: { name: settings.schoolName, address: settings.address, currency: settings.currency },
    },
  });
});
