import { emit } from "../utils/domainEvents.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isSubjectTeacherOf, assertCanViewStudent } from "../utils/studentAccess.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";
import { classIdsFor } from "../services/calendarService.js";
import { deleteStored, saveUpload, sendStoredFile } from "../services/storage.js";
import { firstSignatureProblem } from "../utils/fileSignature.js";
import { MAX_WORK_FILES } from "../middleware/upload.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

const populateAssignment = (query) =>
  query
    .populate({ path: "class", select: "name yearGroup" })
    .populate({ path: "subject", select: "name code" })
    .populate({ path: "teacher", populate: { path: "user", select: "firstName lastName" } });

// Shared by Assignment and Submission controllers: is this user allowed to
// manage (edit/grade) this specific assignment?
export async function assertCanManageAssignment(user, assignment) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const staff = await Staff.findOne({ user: user._id });
    const teacherId = assignment.teacher._id || assignment.teacher;
    if (staff && teacherId.equals(staff._id)) return;
  }
  throw ApiError.forbidden("You do not manage this assignment");
}

// POST /api/assignments
export const createAssignment = asyncHandler(async (req, res) => {
  const { classId, subjectId, title, instructions, resourceUrl, dueDate, maxScore, allowLateSubmission } = req.body;

  let teacherStaffId;
  if (LEADERSHIP_ROLES.includes(req.user.role)) {
    // Leadership creating on behalf of a subject — the subject must still
    // actually be assigned to a teacher in that class; use that teacher.
    const classDoc = await Class.findById(classId);
    if (!classDoc) throw ApiError.notFound("Class not found");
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

  const assignment = await Assignment.create({
    class: classId, subject: subjectId, teacher: teacherStaffId, createdBy: req.user._id,
    title, instructions, resourceUrl: resourceUrl || undefined, dueDate, maxScore, allowLateSubmission,
  });

  await emit("assignment.created", { assignmentId: assignment._id });
  res.status(201).json({
    success: true,
    message: "Assignment created",
    data: { assignment: await populateAssignment(Assignment.findById(assignment._id)) },
  });
});

// GET /api/assignments — scoped by role
export const listAssignments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 50);
  const { classId, subjectId, studentId } = req.query;

  const filter = {};
  if (classId) filter.class = classId;
  if (subjectId) filter.subject = subjectId;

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
  // Leadership roles: unfiltered except by explicit classId/subjectId query params.

  const [items, total] = await Promise.all([
    populateAssignment(Assignment.find(filter)).sort({ dueDate: -1 }).skip(skip).limit(limit),
    Assignment.countDocuments(filter),
  ]);

  // For a student, attach their own submission status inline so the list
  // view doesn't need a second round trip per assignment.
  let submissionByAssignment = new Map();
  if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
    const student = req.user.role === ROLES.STUDENT
      ? await Student.findOne({ user: req.user._id })
      : await Student.findById(studentId);
    const subs = await Submission.find({
      assignment: { $in: items.map((a) => a._id) },
      student: student._id,
    });
    submissionByAssignment = new Map(subs.map((s) => [s.assignment.toString(), s]));
  }

  const withStatus = items.map((a) => {
    const obj = a.toObject();
    if (submissionByAssignment.size > 0 || req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const sub = submissionByAssignment.get(a._id.toString());
      obj.mySubmission = sub
        ? { status: sub.score !== null ? "graded" : sub.isLate ? "late" : "submitted", score: sub.score, isLate: sub.isLate }
        : { status: new Date() > a.dueDate ? "missed" : "pending", score: null, isLate: false };
    }
    return obj;
  });

  res.json({ success: true, data: paginatedResponse({ items: withStatus, total, page, limit }) });
});

// GET /api/assignments/:id
export const getAssignment = asyncHandler(async (req, res) => {
  const assignment = await populateAssignment(Assignment.findById(req.params.id));
  if (!assignment) throw ApiError.notFound("Assignment not found");

  if (req.user.role === ROLES.STUDENT) {
    const student = await Student.findOne({ user: req.user._id });
    if (!student || !student.class || !student.class.equals(assignment.class._id)) {
      throw ApiError.forbidden("This assignment is not for your class");
    }
  } else if (req.user.role === ROLES.PARENT) {
    const { studentId } = req.query;
    if (!studentId) throw ApiError.badRequest("studentId is required");
    const student = await Student.findById(studentId).populate("guardians.parent", "_id");
    if (!student) throw ApiError.notFound("Student not found");
    await assertCanViewStudent(req.user, student);
    if (!student.class || !student.class.equals(assignment.class._id)) {
      throw ApiError.forbidden("This assignment is not for your child's class");
    }
  } else if (!LEADERSHIP_ROLES.includes(req.user.role)) {
    await assertCanManageAssignment(req.user, assignment);
  }

  res.json({ success: true, data: { assignment } });
});

// PATCH /api/assignments/:id
export const updateAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) throw ApiError.notFound("Assignment not found");
  await assertCanManageAssignment(req.user, assignment);

  Object.assign(assignment, req.body);
  await assignment.save();

  res.json({
    success: true,
    message: "Assignment updated",
    data: { assignment: await populateAssignment(Assignment.findById(assignment._id)) },
  });
});

// ───────────────────────── Attachments (worksheets) ─────────────────────────

export const fileView = (f) => ({ _id: f._id, fileName: f.fileName, mimeType: f.mimeType, size: f.size });

// POST /api/assignments/:id/attachments  (multipart: files[])
export const addAttachments = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).select("+attachments.fileKey");
  if (!assignment) throw ApiError.notFound("Assignment not found");
  await assertCanManageAssignment(req.user, assignment);

  const files = req.files ?? [];
  if (files.length === 0) throw ApiError.badRequest("Choose at least one file to attach");
  if (assignment.attachments.length + files.length > MAX_WORK_FILES) {
    throw ApiError.badRequest(`An assignment can have up to ${MAX_WORK_FILES} attachments (it has ${assignment.attachments.length})`);
  }
  const problem = firstSignatureProblem(files);
  if (problem) throw ApiError.badRequest(problem);

  for (const f of files) {
    const fileKey = await saveUpload(f, `assignments/${assignment._id}`);
    assignment.attachments.push({ fileName: f.originalname, mimeType: f.mimetype, size: f.size, fileKey });
  }
  await assignment.save();
  res.status(201).json({ success: true, message: "Attached", data: { attachments: assignment.attachments.map(fileView) } });
});

// DELETE /api/assignments/:id/attachments/:fileId
export const removeAttachment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).select("+attachments.fileKey");
  if (!assignment) throw ApiError.notFound("Assignment not found");
  await assertCanManageAssignment(req.user, assignment);
  const file = assignment.attachments.id(req.params.fileId);
  if (!file) throw ApiError.notFound("Attachment not found");
  await deleteStored(file.fileKey);
  file.deleteOne();
  await assignment.save();
  res.json({ success: true, message: "Removed", data: { attachments: assignment.attachments.map(fileView) } });
});

// GET /api/assignments/:id/attachments/:fileId — the class, their parents, and staff who manage it
export const downloadAttachment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).select("+attachments.fileKey");
  if (!assignment) throw ApiError.notFound("Assignment not found");

  if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
    const classIds = await classIdsFor(req.user);
    if (!classIds.some((c) => String(c) === String(assignment.class))) throw ApiError.forbidden("This assignment is not for your class");
  } else {
    await assertCanManageAssignment(req.user, assignment);
  }

  const file = assignment.attachments.id(req.params.fileId);
  if (!file) throw ApiError.notFound("Attachment not found");
  const ok = await sendStoredFile(res, { key: file.fileKey, fileName: file.fileName, mimeType: file.mimeType });
  if (!ok) throw ApiError.notFound("The stored file could not be found. Ask your teacher to attach it again.");
});
