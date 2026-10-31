import { emit } from "../utils/domainEvents.js";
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
import Result from "../models/Result.js";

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

const isLeader = (user) => LEADERSHIP_ROLES.includes(user.role);
const isFamily = (user) => user.role === ROLES.STUDENT || user.role === ROLES.PARENT;

/** Teachers can only change an assessment while it is open; leadership while it isn't published. */
export function assertAssessmentEditable(user, assessment) {
  if (assessment.status === "published") {
    throw ApiError.conflict("These results are published. Ask leadership to unpublish them before changing marks.");
  }
  if (assessment.status === "submitted" && !isLeader(user)) {
    throw ApiError.conflict("This assessment was submitted for moderation, so it is locked until leadership returns it.");
  }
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
  const { classId, subjectId, termId, studentId, status } = req.query;

  const filter = {};
  if (status) filter.status = status;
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
  if (isFamily(req.user)) filter.status = "published"; // never expose work in progress

  const [docs, total] = await Promise.all([
    populateAssessment(Assessment.find(filter)).sort({ date: -1 }).skip(skip).limit(limit),
    Assessment.countDocuments(filter),
  ]);

  // Completeness (marks entered / students in class), so moderators can see what is missing.
  let items = docs;
  if (!isFamily(req.user) && docs.length) {
    const [entered, sizes] = await Promise.all([
      Result.aggregate([{ $match: { assessment: { $in: docs.map((d) => d._id) } } }, { $group: { _id: "$assessment", n: { $sum: 1 } } }]),
      Student.aggregate([{ $match: { class: { $in: docs.map((d) => d.class._id) }, status: "active" } }, { $group: { _id: "$class", n: { $sum: 1 } } }]),
    ]);
    const enteredBy = new Map(entered.map((e) => [String(e._id), e.n]));
    const sizeBy = new Map(sizes.map((s) => [String(s._id), s.n]));
    items = docs.map((d) => ({
      ...d.toObject(),
      resultsEntered: enteredBy.get(String(d._id)) ?? 0,
      classSize: sizeBy.get(String(d.class._id)) ?? 0,
    }));
  }

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/assessments/:id
export const getAssessment = asyncHandler(async (req, res) => {
  const assessment = await populateAssessment(Assessment.findById(req.params.id));
  if (!assessment) throw ApiError.notFound("Assessment not found");

  if (isFamily(req.user) && assessment.status !== "published") {
    throw ApiError.notFound("Assessment not found");
  }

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
  assertAssessmentEditable(req.user, assessment);

  Object.assign(assessment, req.body);
  await assessment.save();

  res.json({
    success: true,
    message: "Assessment updated",
    data: { assessment: await populateAssessment(Assessment.findById(assessment._id)) },
  });
});

// ───────────────────────── Moderation workflow ─────────────────────────

const respond = async (res, message, id) =>
  res.json({ success: true, message, data: { assessment: await populateAssessment(Assessment.findById(id)) } });

// POST /api/assessments/:id/submit — teacher hands the marks over for moderation
export const submitAssessment = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  await assertCanManageAssessment(req.user, assessment);
  if (assessment.status !== "open") throw ApiError.conflict("This assessment has already been submitted");
  if ((await Result.countDocuments({ assessment: assessment._id })) === 0) {
    throw ApiError.badRequest("Enter at least one mark before submitting");
  }
  Object.assign(assessment, { status: "submitted", submittedAt: new Date(), submittedBy: req.user._id, moderationNote: "" });
  await assessment.save();
  await respond(res, "Submitted for moderation", assessment._id);
});

// POST /api/assessments/:id/return — leadership sends it back with a reason
export const returnAssessment = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  if (assessment.status !== "submitted") throw ApiError.conflict("Only submitted assessments can be returned");
  Object.assign(assessment, { status: "open", moderationNote: req.body.note, submittedAt: null, submittedBy: null });
  await assessment.save();
  await respond(res, "Returned to the teacher", assessment._id);
});

// POST /api/assessments/:id/publish — leadership approves; students and parents can now see it
export const publishAssessment = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  if (assessment.status === "published") throw ApiError.conflict("Already published");

  const [entered, classSize] = await Promise.all([
    Result.countDocuments({ assessment: assessment._id }),
    Student.countDocuments({ class: assessment.class, status: "active" }),
  ]);
  if (entered === 0) throw ApiError.badRequest("There are no marks to publish");
  const missing = Math.max(classSize - entered, 0);
  if (missing > 0 && !req.body.allowMissing) {
    throw new ApiError(409, `${missing} student${missing > 1 ? "s have" : " has"} no mark yet. Publish anyway to leave them blank.`, { missing });
  }
  Object.assign(assessment, { status: "published", publishedAt: new Date(), publishedBy: req.user._id, moderationNote: "" });
  await assessment.save();
  await emit("results.published", { assessmentId: assessment._id });
  await respond(res, "Results published", assessment._id);
});

// POST /api/assessments/:id/unpublish — take results back for correction
export const unpublishAssessment = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  if (assessment.status !== "published") throw ApiError.conflict("This assessment isn't published");
  Object.assign(assessment, { status: "open", moderationNote: req.body.note || "Unpublished for correction", publishedAt: null, publishedBy: null });
  await assessment.save();
  await respond(res, "Results unpublished", assessment._id);
});
