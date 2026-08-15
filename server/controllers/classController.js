import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";

const populateClass = (query) =>
  query
    .populate({ path: "classTeacher", populate: { path: "user", select: "firstName lastName email" } })
    .populate({ path: "subjects.subject", select: "name code" })
    .populate({ path: "subjects.teacher", populate: { path: "user", select: "firstName lastName" } });

// POST /api/classes
export const createClass = asyncHandler(async (req, res) => {
  const { name, yearGroup, academicYearId, capacity } = req.body;

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("That academic year doesn't exist");

  const classDoc = await Class.create({
    name, yearGroup, capacity,
    academicYearId: year._id,
    academicYearLabel: year.label,
  });

  res.status(201).json({ success: true, message: "Class created", data: { class: classDoc } });
});

// GET /api/classes?academicYearId=&yearGroup=&mine=true
export const listClasses = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const { academicYearId, yearGroup, status, mine } = req.query;

  const filter = {};
  if (academicYearId) filter.academicYearId = academicYearId;
  if (yearGroup) filter.yearGroup = yearGroup;
  filter.status = status || "active";

  // "mine=true": a teacher viewing only classes they're actually involved
  // with (as class teacher OR as a subject teacher within the class).
  // "mine=true": classes I'm connected to in any capacity (class teacher OR
  // a subject teacher) — used for general "my classes" viewing.
  // "mine=classTeacher": only classes where I'm specifically the class
  // (form) teacher — used by the Attendance picker, since the daily
  // register belongs to the class teacher, not every subject teacher.
  if (mine === "true" || mine === "classTeacher") {
    const staff = await Staff.findOne({ user: req.user._id });
    if (!staff) {
      return res.json({ success: true, data: paginatedResponse({ items: [], total: 0, page, limit }) });
    }
    if (mine === "classTeacher") {
      filter.classTeacher = staff._id;
    } else {
      filter.$or = [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }];
    }
  }

  const [items, total] = await Promise.all([
    populateClass(Class.find(filter)).sort({ yearGroup: 1, name: 1 }).skip(skip).limit(limit),
    Class.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/classes/:id
export const getClass = asyncHandler(async (req, res) => {
  const classDoc = await populateClass(Class.findById(req.params.id));
  if (!classDoc) throw ApiError.notFound("Class not found");
  res.json({ success: true, data: { class: classDoc } });
});

// PATCH /api/classes/:id
export const updateClass = asyncHandler(async (req, res) => {
  const classDoc = await Class.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!classDoc) throw ApiError.notFound("Class not found");
  res.json({ success: true, message: "Class updated", data: { class: classDoc } });
});

// PATCH /api/classes/:id/teacher — set/replace the class (form) teacher
export const setClassTeacher = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.body.staffId);
  if (!staff) throw ApiError.notFound("Staff member not found");

  const classDoc = await Class.findByIdAndUpdate(
    req.params.id,
    { classTeacher: staff._id },
    { new: true }
  );
  if (!classDoc) throw ApiError.notFound("Class not found");

  res.json({ success: true, message: "Class teacher assigned", data: { class: await populateClass(Class.findById(classDoc._id)) } });
});

// POST /api/classes/:id/subjects — add or update a subject-teacher pairing
export const addClassSubject = asyncHandler(async (req, res) => {
  const { subjectId, teacherId } = req.body;

  const [classDoc, subject] = await Promise.all([
    Class.findById(req.params.id),
    Subject.findById(subjectId),
  ]);
  if (!classDoc) throw ApiError.notFound("Class not found");
  if (!subject) throw ApiError.notFound("Subject not found");

  if (teacherId) {
    const teacher = await Staff.findById(teacherId);
    if (!teacher) throw ApiError.notFound("Teacher not found");
  }

  const existingIndex = classDoc.subjects.findIndex((s) => s.subject.equals(subjectId));
  if (existingIndex >= 0) {
    classDoc.subjects[existingIndex].teacher = teacherId || null;
  } else {
    classDoc.subjects.push({ subject: subjectId, teacher: teacherId || null });
  }
  await classDoc.save();

  res.json({
    success: true,
    message: "Subject assigned to class",
    data: { class: await populateClass(Class.findById(classDoc._id)) },
  });
});

// DELETE /api/classes/:id/subjects/:subjectId
export const removeClassSubject = asyncHandler(async (req, res) => {
  const classDoc = await Class.findById(req.params.id);
  if (!classDoc) throw ApiError.notFound("Class not found");

  classDoc.subjects = classDoc.subjects.filter((s) => !s.subject.equals(req.params.subjectId));
  await classDoc.save();

  res.json({
    success: true,
    message: "Subject removed from class",
    data: { class: await populateClass(Class.findById(classDoc._id)) },
  });
});

// GET /api/classes/:id/students — the class roster
export const getClassStudents = asyncHandler(async (req, res) => {
  const classDoc = await Class.findById(req.params.id);
  if (!classDoc) throw ApiError.notFound("Class not found");

  const students = await Student.find({ class: classDoc._id, status: "active" })
    .populate("user", "firstName lastName email")
    .sort({ "user.lastName": 1 });

  res.json({ success: true, data: { students } });
});

// POST /api/classes/:id/students — assign a student to this class
export const addStudentToClass = asyncHandler(async (req, res) => {
  const classDoc = await Class.findById(req.params.id);
  if (!classDoc) throw ApiError.notFound("Class not found");

  const student = await Student.findById(req.body.studentId);
  if (!student) throw ApiError.notFound("Student not found");

  if (classDoc.capacity) {
    const currentCount = await Student.countDocuments({ class: classDoc._id, status: "active" });
    if (currentCount >= classDoc.capacity) {
      throw ApiError.badRequest(`This class is at capacity (${classDoc.capacity} students)`);
    }
  }

  // Keep yearGroup consistent between the student and the class they're placed in.
  student.class = classDoc._id;
  student.yearGroup = classDoc.yearGroup;
  await student.save();
  await student.populate("user", "firstName lastName email");

  res.json({ success: true, message: "Student added to class", data: { student } });
});

// DELETE /api/classes/:id/students/:studentId
export const removeStudentFromClass = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.studentId, class: req.params.id });
  if (!student) throw ApiError.notFound("Student is not assigned to this class");

  student.class = null;
  await student.save();

  res.json({ success: true, message: "Student removed from class" });
});
