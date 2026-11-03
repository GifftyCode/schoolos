import Staff from "../models/Staff.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendAccountInvite } from "../utils/invites.js";
import { createStaffMember } from "../services/enrolment.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

// POST /api/staff: creates the User (login) AND the Staff profile together, atomically
// (see services/enrolment.js, shared with bulk import).
export const createStaff = asyncHandler(async (req, res) => {
  const { staff, tempPassword } = await createStaffMember(req.body);

  // Invite by email; only if that fails (or no mail provider is configured)
  // do we hand the admin a temporary password to relay manually.
  const invited = await sendAccountInvite(staff.user);

  res.status(201).json({
    success: true,
    message: invited ? "Staff account created and invitation emailed" : "Staff account created",
    data: {
      staff,
      invited,
      tempPassword: invited ? undefined : tempPassword,
    },
  });
});

// GET /api/staff?search=&role=&page=&limit=
export const listStaff = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, role, status } = req.query;

  const match = {};
  if (role) match.role = role;

  const userFilter = {};
  if (search) {
    userFilter.$or = [
      { firstName: { $regex: search, $options: "i" } },
      { lastName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  if (role) userFilter.role = role;

  const userIds = search || role ? await User.find(userFilter).distinct("_id") : null;

  const staffFilter = {};
  if (userIds) staffFilter.user = { $in: userIds };
  if (status) staffFilter.status = status;

  const [items, total] = await Promise.all([
    Staff.find(staffFilter)
      .populate("user", "-password -refreshTokens")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Staff.countDocuments(staffFilter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/staff/:id
export const getStaff = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.params.id).populate("user", "-password -refreshTokens");
  if (!staff) throw ApiError.notFound("Staff member not found");
  res.json({ success: true, data: { staff } });
});

// PATCH /api/staff/:id
export const updateStaff = asyncHandler(async (req, res) => {
  const { phone, ...staffFields } = req.body;
  const staff = await Staff.findById(req.params.id);
  if (!staff) throw ApiError.notFound("Staff member not found");

  Object.assign(staff, staffFields);
  await staff.save();

  if (phone) {
    await User.findByIdAndUpdate(staff.user, { phone });
  }

  await staff.populate("user", "-password -refreshTokens");
  res.json({ success: true, message: "Staff profile updated", data: { staff } });
});

// PATCH /api/staff/:id/deactivate — soft-disable: revokes login without deleting records
export const deactivateStaff = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.params.id);
  if (!staff) throw ApiError.notFound("Staff member not found");

  staff.status = "inactive";
  await staff.save();
  await User.findByIdAndUpdate(staff.user, { isActive: false, refreshTokens: [] });

  res.json({ success: true, message: "Staff account deactivated" });
});
