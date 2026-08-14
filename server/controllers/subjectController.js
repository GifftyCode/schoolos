import Subject from "../models/Subject.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

export const createSubject = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const existing = await Subject.findOne({ code: code.toUpperCase() });
  if (existing) throw ApiError.conflict(`A subject with code "${code.toUpperCase()}" already exists`);

  const subject = await Subject.create(req.body);
  res.status(201).json({ success: true, message: "Subject created", data: { subject } });
});

export const listSubjects = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50); // subjects lists are usually small
  const { search, department, isActive } = req.query;

  const filter = {};
  if (department) filter.department = department;
  if (isActive !== undefined) filter.isActive = isActive === "true";
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { code: { $regex: search, $options: "i" } },
    ];
  }

  const [items, total] = await Promise.all([
    Subject.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
    Subject.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

export const updateSubject = asyncHandler(async (req, res) => {
  const subject = await Subject.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!subject) throw ApiError.notFound("Subject not found");
  res.json({ success: true, message: "Subject updated", data: { subject } });
});
