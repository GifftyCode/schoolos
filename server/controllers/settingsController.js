import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { REGION } from "../config/region.js";

// GET /api/settings — readable by any authenticated user (frontend needs
// currency/school name everywhere), writes are admin-only (enforced in routes).
export const getSettings = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  res.json({ success: true, data: { settings } });
});

// PATCH /api/settings
export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  Object.assign(settings, req.body);
  await settings.save();
  res.json({ success: true, message: "Settings updated", data: { settings } });
});

// PATCH /api/settings/grading-bands
export const updateGradingBands = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  settings.gradingBands = req.body.gradingBands;
  await settings.save();
  res.json({ success: true, message: "Grading system updated", data: { settings } });
});

// POST /api/settings/academic-years
export const createAcademicYear = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  const isFirst = settings.academicYears.length === 0;
  settings.academicYears.push({ ...req.body, isCurrent: isFirst, terms: [] });
  await settings.save();
  res.status(201).json({ success: true, message: "Academic year created", data: { settings } });
});

// PATCH /api/settings/academic-years/:yearId/activate — makes this the current
// year and un-sets isCurrent on every other year (only one can be active).
export const setCurrentAcademicYear = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(req.params.yearId);
  if (!year) throw ApiError.notFound("Academic year not found");

  settings.academicYears.forEach((y) => {
    y.isCurrent = y._id.equals(year._id);
  });
  await settings.save();
  res.json({ success: true, message: `${year.label} set as current academic year`, data: { settings } });
});

// POST /api/settings/academic-years/:yearId/terms
export const addTerm = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(req.params.yearId);
  if (!year) throw ApiError.notFound("Academic year not found");

  year.terms.push(req.body);
  await settings.save();
  res.status(201).json({ success: true, message: "Term added", data: { settings } });
});

// GET /api/settings/region (public): the school's regional profile, so every screen formats dates, money and phone
// numbers the way people there write them. Nothing private is in it.
export const getRegion = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();
  res.set("Cache-Control", "public, max-age=300");
  res.json({ success: true, data: { country: REGION.country, countryName: REGION.countryName, locale: REGION.locale, timezone: REGION.timezone, dial: REGION.dial, currency: settings.currency } });
});
