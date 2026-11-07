import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";
import { renderReceipt, renderStatement } from "../services/pdfReports.js";

const FINANCE_VIEW_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const round2 = (n) => Math.round(n * 100) / 100;
const safe = (s) => String(s).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

const schoolInfo = (s) => ({ name: s.schoolName, address: s.address, phone: s.phone, email: s.email });
const nameOf = (student) => `${student.user.firstName} ${student.user.lastName}`;

function sendPdf(res, buffer, filename) {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}.pdf"`,
    "Content-Length": buffer.length,
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
}

/** Staff in finance roles see any student; everyone else must be allowed to view this student. */
async function loadStudent(req, studentId) {
  const student = mongoose.isValidObjectId(studentId)
    ? await Student.findById(studentId).populate("user", "firstName lastName").populate("class", "name").populate("guardians.parent", "_id")
    : null;
  if (!student) throw ApiError.notFound("Student not found");
  if (!FINANCE_VIEW_ROLES.includes(req.user.role)) await assertCanViewStudent(req.user, student);
  return student;
}

// GET /api/finance/payments/:id/receipt.pdf
export const receiptPdf = asyncHandler(async (req, res) => {
  const payment = mongoose.isValidObjectId(req.params.id) ? await Payment.findById(req.params.id).populate("recordedBy", "firstName lastName") : null;
  if (!payment) throw ApiError.notFound("Payment not found");
  const student = await loadStudent(req, payment.student);
  const [invoice, settings, earlier] = await Promise.all([
    Invoice.findById(payment.invoice),
    SchoolSettings.getSettings(),
    // What had been paid on the invoice by the time of this payment, so the balance is right even for old receipts.
    Payment.aggregate([{ $match: { invoice: payment.invoice, $or: [{ createdAt: { $lt: payment.createdAt } }, { _id: payment._id }] } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
  ]);
  const paidThen = earlier[0]?.total ?? payment.amount;
  const pdf = await renderReceipt({
    school: schoolInfo(settings),
    student: { name: nameOf(student), studentId: student.studentId },
    invoice,
    payment: { ...payment.toObject(), recordedByName: payment.recordedBy ? `${payment.recordedBy.firstName} ${payment.recordedBy.lastName}` : undefined },
    balanceAfter: Math.max(round2(invoice.totalAmount - paidThen), 0),
    currency: settings.currency,
    lang: req.user.language,
  });
  sendPdf(res, pdf, `Receipt_${safe(payment.receiptNumber)}`);
});

// GET /api/finance/statement/:studentId.pdf?academicYearId=
export const statementPdf = asyncHandler(async (req, res) => {
  const student = await loadStudent(req, req.params.studentId);
  const filter = { student: student._id, ...(req.query.academicYearId && mongoose.isValidObjectId(req.query.academicYearId) ? { academicYearId: req.query.academicYearId } : {}) };
  const invoices = await Invoice.find(filter).sort({ createdAt: 1 });
  const byId = new Map(invoices.map((i) => [String(i._id), i]));
  const payments = (await Payment.find({ invoice: { $in: invoices.map((i) => i._id) } }).sort({ paidAt: 1 }))
    .map((p) => ({ ...p.toObject(), invoiceNumber: byId.get(String(p.invoice))?.invoiceNumber ?? "" }));
  const settings = await SchoolSettings.getSettings();
  const scope = invoices[0] && filter.academicYearId ? invoices[0].academicYearLabel : undefined;
  const pdf = await renderStatement({
    school: schoolInfo(settings),
    student: { name: nameOf(student), studentId: student.studentId, className: student.class?.name, yearGroup: student.yearGroup },
    invoices: invoices.map((i) => i.toObject()), payments, currency: settings.currency, scope, lang: req.user.language,
  });
  sendPdf(res, pdf, `Statement_${safe(student.studentId)}`);
});
