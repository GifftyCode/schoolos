import Assessment from "../models/Assessment.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isSubjectTeacherOf, assertCanViewStudent } from "../utils/studentAccess.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

const populateAssessment = (query) =>
  query
    .populate({ path: "class", select: "name yearGroup" })
    .populate({ path: "subject", select: "name code" })
    .populate({ path: "teacher", populate: { path: "user", select: "firstName lastName" } });

// Shared by Assessment and Result controllers — same pattern as
// assignmentController.assertCanManageAssignment.
export async function assertCanManageAssessment(user, assessment) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: user._id });
    const teacherId = assessment.teacher._id || assessment.teacher;
    if (staff && teacherId.equals(staff._id)) return;
  }
  throw ApiError.forbidden("You do not manage this assessment");
}

// POST /api/assessments
export const createAssessment = asyncHandler(async (req, res) => {
  const { classId, subjectId, termId, name, type, maxScore, weight, date } = req.body;

  const classDoc = await Class.findById(classId);
  if (!classDoc) throw ApiError.notFound("Class not found");

  let teacherStaffId;
  if (LEADERSHIP_ROLES.includes(req.user.role)) {
    const pairing = classDoc.subjects.find((s) => s.subject.equals(subjectId));
    if (!pairing || !pairing.teacher) {
      throw ApiError.badRequest("This subject has no teacher assigned in this class yet");
    }
    teacherStaffId = pairing.teacher;
  } else {
    const allowed = await isSubjectTeacherOf(req.user, classId, subjectId);
    if (!allowed) throw ApiError.forbidden("You are not assigned to teach this subject in this class");
    const staff = await Staff.findOne({ user: req.user._id });
    teacherStaffId = staff._id;
  }

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(classDoc.academicYearId);
  if (!year) throw ApiError.badRequest("This class's academic year no longer exists");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Select a valid term");

  const assessment = await Assessment.create({
    class: classId, subject: subjectId, teacher: teacherStaffId, createdBy: req.user._id,
    academicYearId: year._id, academicYearLabel: year.label,
    termId: term._id, termLabel: term.name,
    name, type, maxScore, weight, date,
  });

  res.status(201).json({
    success: true,
    message: "Assessment created",
    data: { assessment: await populateAssessment(Assessment.findById(assessment._id)) },
  });
});

// GET /api/assessments — scoped by role, same pattern as listAssignments
export const listAssessments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const { classId, subjectId, termId, studentId } = req.query;

  const filter = {};
  if (classId) filter.class = classId;
  if (subjectId) filter.subject = subjectId;
  if (termId) filter.termId = termId;

  if (req.user.role === ROLES.STUDENT) {
    const student = await Student.findOne({ user: req.user._id });
    if (!student || !student.class) {
      return res.json({ success: true, data: paginatedResponse({ items: [], total: 0, page, limit }) });
    }
    filter.class = student.class;
  } else if (req.user.role === ROLES.PARENT) {
    if (!studentId) throw ApiError.badRequest("studentId is required");
    const student = await Student.findById(studentId).populate("guardians.parent", "_id");
    if (!student) throw ApiError.notFound("Student not found");
    await assertCanViewStudent(req.user, student);
    if (!student.class) {
      return res.json({ success: true, data: paginatedResponse({ items: [], total: 0, page, limit }) });
    }
    filter.class = student.class;
  } else if (req.user.role === ROLES.TEACHER || req.user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: req.user._id });
    if (!staff) {
      return res.json({ success: true, data: paginatedResponse({ items: [], total: 0, page, limit }) });
    }
    filter.teacher = staff._id;
  }
  // Leadership: unfiltered except explicit query params above.

  const [items, total] = await Promise.all([
    populateAssessment(Assessment.find(filter)).sort({ date: -1 }).skip(skip).limit(limit),
    Assessment.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/assessments/:id
export const getAssessment = asyncHandler(async (req, res) => {
  const assessment = await populateAssessment(Assessment.findById(req.params.id));
  if (!assessment) throw ApiError.notFound("Assessment not found");

  if (req.user.role === ROLES.STUDENT) {
    const student = await Student.findOne({ user: req.user._id });
    if (!student || !student.class || !student.class.equals(assessment.class._id)) {
      throw ApiError.forbidden("This assessment is not for your class");
    }
  } else if (req.user.role === ROLES.PARENT) {
    const { studentId } = req.query;
    if (!studentId) throw ApiError.badRequest("studentId is required");
    const student = await Student.findById(studentId).populate("guardians.parent", "_id");
    if (!student) throw ApiError.notFound("Student not found");
    await assertCanViewStudent(req.user, student);
    if (!student.class || !student.class.equals(assessment.class._id)) {
      throw ApiError.forbidden("This assessment is not for your child's class");
    }
  } else if (!LEADERSHIP_ROLES.includes(req.user.role)) {
    await assertCanManageAssessment(req.user, assessment);
  }

  res.json({ success: true, data: { assessment } });
});

// PATCH /api/assessments/:id
export const updateAssessment = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  await assertCanManageAssessment(req.user, assessment);

  Object.assign(assessment, req.body);
  await assessment.save();

  res.json({
    success: true,
    message: "Assessment updated",
    data: { assessment: await populateAssessment(Assessment.findById(assessment._id)) },
  });
});
