import FeeStructure from "../models/FeeStructure.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

// POST /api/finance/fee-structures
export const createFeeStructure = asyncHandler(async (req, res) => {
  const { name, academicYearId, termId, yearGroup, boardingStatus, items } = req.body;

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const feeStructure = await FeeStructure.create({
    name, yearGroup, boardingStatus, items,
    academicYearId: year._id, academicYearLabel: year.label,
    termId: term._id, termLabel: term.name,
    createdBy: req.user._id,
  });

  res.status(201).json({ success: true, message: "Fee structure created", data: { feeStructure } });
});

// GET /api/finance/fee-structures?academicYearId=&termId=&yearGroup=
export const listFeeStructures = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const { academicYearId, termId, yearGroup } = req.query;

  const filter = {};
  if (academicYearId) filter.academicYearId = academicYearId;
  if (termId) filter.termId = termId;
  if (yearGroup) filter.yearGroup = yearGroup;

  const [items, total] = await Promise.all([
    FeeStructure.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    FeeStructure.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/finance/fee-structures/:id
export const getFeeStructure = asyncHandler(async (req, res) => {
  const feeStructure = await FeeStructure.findById(req.params.id);
  if (!feeStructure) throw ApiError.notFound("Fee structure not found");
  res.json({ success: true, data: { feeStructure } });
});

// PATCH /api/finance/fee-structures/:id — editing never touches invoices
// already generated from it (see Invoice's snapshot pattern)
export const updateFeeStructure = asyncHandler(async (req, res) => {
  const feeStructure = await FeeStructure.findByIdAndUpdate(req.params.id, req.body, {
    new: true, runValidators: true,
  });
  if (!feeStructure) throw ApiError.notFound("Fee structure not found");
  res.json({ success: true, message: "Fee structure updated", data: { feeStructure } });
});
