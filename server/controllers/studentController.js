import Student from "../models/Student.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";
import { enrolStudent, inviteNewGuardians } from "../services/enrolment.js";

// POST /api/students: creates the student's own login, links/creates each guardian's login and the Student profile,
// all in one transaction (see services/enrolment.js, shared with bulk import).
export const createStudent = asyncHandler(async (req, res) => {
  const { student, credentials, newGuardians } = await enrolStudent(req.body);
  // Students keep on-screen credentials: when the email is auto-generated there is no real mailbox to send to.
  await inviteNewGuardians(newGuardians);
  res.status(201).json({ success: true, message: "Student enrolled", data: { student, credentials } });
});

// GET /api/students?search=&yearGroup=&status=&page=&limit=
export const listStudents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, yearGroup, status } = req.query;

  const filter = {};
  if (yearGroup) filter.yearGroup = yearGroup;
  if (status) filter.status = status;

  // Least-privilege: a teacher only ever sees students in classes they
  // actually teach (as class teacher or a subject teacher), never the
  // whole school roster. Admin/principal/VP/admissions officer are the
  // roles that legitimately need the unscoped list.
  if (req.user.role === ROLES.TEACHER) {
    const staff = await Staff.findOne({ user: req.user._id });
    if (!staff) {
      return res.json({ success: true, data: paginatedResponse({ items: [], total: 0, page, limit }) });
    }
    const classIds = await Class.find({
      $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }],
    }).distinct("_id");
    filter.class = { $in: classIds };
  }

  if (search) {
    const userIds = await User.find({
      role: ROLES.STUDENT,
      $or: [
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ],
    }).distinct("_id");
    filter.$or = [{ user: { $in: userIds } }, { studentId: { $regex: search, $options: "i" } }];
  }

  const [items, total] = await Promise.all([
    Student.find(filter)
      .populate("user", "-password -refreshTokens")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Student.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/students/:id
export const getStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id)
    .populate("user", "-password -refreshTokens")
    .populate("guardians.parent", "-password -refreshTokens");
  if (!student) throw ApiError.notFound("Student not found");

  // Shared with Attendance and every future per-student module — see
  // utils/studentAccess.js for the single source of truth on this rule.
  await assertCanViewStudent(req.user, student);

  res.json({ success: true, data: { student } });
});

// GET /api/students/me/children — parent's own children, for the parent dashboard
export const getMyChildren = asyncHandler(async (req, res) => {
  const students = await Student.find({ "guardians.parent": req.user._id })
    .populate("user", "-password -refreshTokens");
  res.json({ success: true, data: { students } });
});

// PATCH /api/students/:id
export const updateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) throw ApiError.notFound("Student not found");

  Object.assign(student, req.body);
  await student.save();
  await student.populate("user", "-password -refreshTokens");

  res.json({ success: true, message: "Student record updated", data: { student } });
});

// PATCH /api/students/:id/withdraw
export const withdrawStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) throw ApiError.notFound("Student not found");

  student.status = "withdrawn";
  await student.save();
  await User.findByIdAndUpdate(student.user, { isActive: false, refreshTokens: [] });

  res.json({ success: true, message: "Student withdrawn" });
});
