import mongoose from "mongoose";
import Student from "../models/Student.js";
import User from "../models/User.js";
import SchoolSettings from "../models/SchoolSettings.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getNextSequence } from "../models/Counter.js";
import { generateTempPassword } from "../utils/userProvisioning.js";
import { sendAccountInvite } from "../utils/invites.js";
import { generateStudentEmail } from "../utils/generateStudentEmail.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { ROLES } from "../utils/roles.js";

// POST /api/students — creates the student's own login, links/creates each
// guardian's login, and creates the Student profile — all in one transaction.
export const createStudent = asyncHandler(async (req, res) => {
  const {
    firstName, lastName, email, dateOfBirth, gender, nationality,
    yearGroup, boardingStatus, allergies, emergencyContactName,
    emergencyContactPhone, guardians,
  } = req.body;

  if (email) {
    const existingStudentEmail = await User.findOne({ email });
    if (existingStudentEmail) throw ApiError.conflict("An account with this email already exists");
  }

  const session = await mongoose.startSession();
  let student;
  const credentials = []; // { email, tempPassword, isNew } for admin to relay
  const newGuardians = []; // { user, cred } — invited by email after commit

  try {
    await session.withTransaction(async () => {
      // withTransaction may retry this callback; start from a clean slate.
      credentials.length = 0;
      newGuardians.length = 0;
      // studentId is generated first because the auto-generated email (when
      // the admin leaves email blank) is built from it — see
      // utils/generateStudentEmail.js.
      const seq = await getNextSequence("student");
      const studentId = `STU-${String(seq).padStart(4, "0")}`;

      let finalEmail = email;
      if (!finalEmail) {
        const settings = await SchoolSettings.getSettings();
        finalEmail = generateStudentEmail({
          firstName, lastName, studentId, domain: settings.studentEmailDomain,
        });
      }

      const studentTempPassword = generateTempPassword();
      const [studentUser] = await User.create(
        [{ firstName, lastName, email: finalEmail, role: ROLES.STUDENT, password: studentTempPassword }],
        { session }
      );
      credentials.push({ role: "student", email: finalEmail, tempPassword: studentTempPassword, isNew: true });

      const guardianLinks = [];
      for (const g of guardians) {
        let parentUser = await User.findOne({ email: g.email }).session(session);

        if (parentUser && parentUser.role !== ROLES.PARENT) {
          throw ApiError.conflict(
            `${g.email} already exists as a ${parentUser.role.replace("_", " ")}, cannot also be a parent`
          );
        }

        let isNew = false;
        if (!parentUser) {
          const tempPassword = generateTempPassword();
          [parentUser] = await User.create(
            [{
              firstName: g.firstName, lastName: g.lastName, email: g.email,
              phone: g.phone, role: ROLES.PARENT, password: tempPassword,
            }],
            { session }
          );
          isNew = true;
          const cred = { role: "parent", email: g.email, tempPassword, isNew };
          credentials.push(cred);
          newGuardians.push({ user: parentUser, cred });
        }

        guardianLinks.push({
          parent: parentUser._id,
          relationship: g.relationship,
          isPrimary: g.isPrimary,
        });
      }

      [student] = await Student.create(
        [{
          user: studentUser._id, studentId, dateOfBirth, gender, nationality,
          yearGroup, boardingStatus, allergies, emergencyContactName,
          emergencyContactPhone, guardians: guardianLinks, admissionDate: new Date(),
        }],
        { session }
      );

      student = await student.populate([
        { path: "user", select: "-password -refreshTokens" },
        { path: "guardians.parent", select: "-password -refreshTokens" },
      ]);
    });
  } finally {
    session.endSession();
  }

  // New guardians get an emailed invite and never see a password shown on
  // screen. Students keep the on-screen credentials: when the email is
  // auto-generated there is no real mailbox to send to.
  for (const { user, cred } of newGuardians) {
    if (await sendAccountInvite(user)) {
      cred.invited = true;
      delete cred.tempPassword;
    }
  }

  res.status(201).json({
    success: true,
    message: "Student enrolled",
    data: { student, credentials },
  });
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
