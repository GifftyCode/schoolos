import Invoice from "../models/Invoice.js";
import Payment from "../models/Payment.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { createCache } from "../utils/ttlCache.js";

const FINANCE_VIEW_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

// GET /api/finance/summary — every number here is a real aggregation, never hardcoded
export const FINANCE_VIEW_ROLE_LIST = FINANCE_VIEW_ROLES;

// Shared by the finance page and the dashboard so both always agree.
const summaryCache = createCache({ ttlMs: 30_000 });
export const computeFinanceSummary = () => summaryCache.get("summary", computeFresh);

async function computeFresh() {
  const settings = await SchoolSettings.getSettings();
  const currentYear = settings.academicYears.find((y) => y.isCurrent);
  const currentTerm = currentYear?.terms?.find(
    (t) => new Date() >= t.startDate && new Date() <= t.endDate
  ) || currentYear?.terms?.[currentYear.terms.length - 1];

  const [totalRevenueAgg, revenueThisTermAgg, outstandingAgg, statusCounts, overdueCount, recentPayments] = await Promise.all([
    Payment.aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }]),
    currentTerm
      ? Payment.aggregate([
          { $lookup: { from: "invoices", localField: "invoice", foreignField: "_id", as: "inv" } },
          { $unwind: "$inv" },
          { $match: { "inv.termId": currentTerm._id } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
      : [],
    Invoice.aggregate([
      { $match: { status: { $ne: "cancelled" } } },
      { $group: { _id: null, total: { $sum: { $subtract: ["$totalAmount", "$amountPaid"] } } } },
    ]),
    Invoice.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Invoice.countDocuments({ status: { $in: ["unpaid", "partially_paid"] }, dueDate: { $lt: new Date() } }),
    Payment.find().sort({ paidAt: -1 }).limit(10)
      .populate({ path: "student", populate: { path: "user", select: "firstName lastName" } })
      .populate("invoice", "invoiceNumber"),
  ]);

  const counts = Object.fromEntries(statusCounts.map((s) => [s._id, s.count]));

  return {
      currency: settings.currency,
      totalRevenue: totalRevenueAgg[0]?.total || 0,
      revenueThisTerm: revenueThisTermAgg[0]?.total || 0,
      outstandingFees: outstandingAgg[0]?.total || 0,
      invoiceCounts: {
        unpaid: counts.unpaid || 0,
        partiallyPaid: counts.partially_paid || 0,
        paid: counts.paid || 0,
        cancelled: counts.cancelled || 0,
        overdue: overdueCount, // live count, not the stored 'overdue' status — see financeHelpers.js
      },
      recentPayments,
  };
}

export const getFinanceSummary = asyncHandler(async (req, res) => {
  if (!FINANCE_VIEW_ROLES.includes(req.user.role)) throw ApiError.forbidden();
  res.json({ success: true, data: await computeFinanceSummary() });
});
