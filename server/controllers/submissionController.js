import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanManageAssignment } from "./assignmentController.js";
import { ROLES } from "../utils/roles.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { deleteStored, saveUpload, sendStoredFile } from "../services/storage.js";
import { firstSignatureProblem } from "../utils/fileSignature.js";
import { MAX_WORK_FILES } from "../middleware/upload.js";
import { submitFieldsSchema } from "../validators/assignmentValidators.js";

// POST /api/assignments/:id/submissions — student submits/resubmits their own work.
// JSON (text/link) or multipart (with files[]). Resubmitting keeps earlier files unless
// `keepFileIds` says otherwise; graded work is locked.
export const submitAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) throw ApiError.notFound("Assignment not found");

  const student = await Student.findOne({ user: req.user._id });
  if (!student || !student.class || !student.class.equals(assignment.class)) {
    throw ApiError.forbidden("This assignment is not for your class");
  }

  const isLate = new Date() > assignment.dueDate;
  if (isLate && !assignment.allowLateSubmission) {
    throw ApiError.badRequest("The deadline has passed and this assignment does not accept late submissions");
  }

  const existing = await Submission.findOne({ assignment: assignment._id, student: student._id }).select("+files.fileKey");
  if (existing && existing.score !== null) {
    throw ApiError.badRequest("This submission has already been graded and can no longer be changed");
  }

  const parsed = submitFieldsSchema.safeParse(req.body);
  if (!parsed.success) {
    throw ApiError.badRequest("Validation failed", parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  }
  const { content, resourceUrl, keepFileIds } = parsed.data;
  const newFiles = req.files ?? [];

  const previous = existing?.files ?? [];
  const kept = keepFileIds ? previous.filter((f) => keepFileIds.includes(String(f._id))) : previous;
  const dropped = previous.filter((f) => !kept.includes(f));

  if (kept.length + newFiles.length > MAX_WORK_FILES) {
    throw ApiError.badRequest(`You can submit up to ${MAX_WORK_FILES} files`);
  }
  if (!content && !resourceUrl && kept.length + newFiles.length === 0) {
    throw ApiError.badRequest("Submit some text, a link, or a file", [{ field: "content", message: "Submit some text, a link, or a file" }]);
  }
  const problem = firstSignatureProblem(newFiles);
  if (problem) throw ApiError.badRequest(problem);

  // Only touch storage once everything has been validated.
  const stored = [];
  for (const f of newFiles) {
    const fileKey = await saveUpload(f, `submissions/${assignment._id}/${student._id}`);
    stored.push({ fileName: f.originalname, mimeType: f.mimetype, size: f.size, fileKey });
  }

  let submission;
  if (existing) {
    existing.content = content || "";
    existing.resourceUrl = resourceUrl || "";
    existing.files = [...kept.map((f) => f.toObject()), ...stored];
    existing.submittedAt = new Date();
    existing.isLate = isLate;
    submission = await existing.save();
    await Promise.all(dropped.map((f) => deleteStored(f.fileKey)));
  } else {
    submission = await Submission.create({
      assignment: assignment._id, student: student._id,
      content: content || "", resourceUrl: resourceUrl || "", files: stored, isLate,
    });
  }

  const fresh = await Submission.findById(submission._id); // fileKey is not selected, so it can't leak
  res.status(existing ? 200 : 201).json({
    success: true,
    message: isLate ? "Submitted late" : "Submitted",
    data: { submission: fresh },
  });
});

// GET /api/assignments/:id/submissions/:studentId/files/:fileId — the student, their parents, and the assignment's staff
export const downloadSubmissionFile = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) throw ApiError.notFound("Assignment not found");
  const student = await Student.findById(req.params.studentId).populate("guardians.parent", "_id").populate("user", "_id");
  if (!student) throw ApiError.notFound("Student not found");

  if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
    await assertCanViewStudent(req.user, student); // a student only their own; a parent only their child
  } else {
    await assertCanManageAssignment(req.user, assignment);
  }

  const submission = await Submission.findOne({ assignment: assignment._id, student: student._id }).select("+files.fileKey");
  const file = submission?.files.id(req.params.fileId);
  if (!file) throw ApiError.notFound("File not found");
  const ok = await sendStoredFile(res, { key: file.fileKey, fileName: file.fileName, mimeType: file.mimeType });
  if (!ok) throw ApiError.notFound("The stored file could not be found. Ask the student to resubmit it.");
});

// GET /api/assignments/:id/my-submission — the logged-in student's own submission, or null
export const getMySubmission = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ user: req.user._id });
  if (!student) throw ApiError.notFound("No student profile is linked to this account");

  const submission = await Submission.findOne({ assignment: req.params.id, student: student._id });
  res.json({ success: true, data: { submission } });
});

// GET /api/assignments/:id/submissions — full roster merged with submission
// status, for the teacher's review screen
export const listSubmissions = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).populate("class", "_id");
  if (!assignment) throw ApiError.notFound("Assignment not found");
  await assertCanManageAssignment(req.user, assignment);

  const [students, submissions] = await Promise.all([
    Student.find({ class: assignment.class._id, status: "active" })
      .populate("user", "firstName lastName")
      .sort({ "user.lastName": 1 }),
    Submission.find({ assignment: assignment._id }),
  ]);

  const byStudent = new Map(submissions.map((s) => [s.student.toString(), s]));
  const roster = students.map((s) => {
    const sub = byStudent.get(s._id.toString());
    return {
      studentId: s._id,
      studentCode: s.studentId,
      name: `${s.user.firstName} ${s.user.lastName}`,
      submission: sub || null,
    };
  });

  res.json({ success: true, data: { roster, maxScore: assignment.maxScore } });
});

// PATCH /api/assignments/:id/submissions/:studentId — grade one student's submission
export const gradeSubmission = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) throw ApiError.notFound("Assignment not found");
  await assertCanManageAssignment(req.user, assignment);

  const { score, feedback } = req.body;
  if (score > assignment.maxScore) {
    throw ApiError.badRequest(`Score cannot exceed the maximum of ${assignment.maxScore}`);
  }

  const submission = await Submission.findOne({ assignment: assignment._id, student: req.params.studentId });
  if (!submission) throw ApiError.notFound("This student has not submitted this assignment yet");

  submission.score = score;
  submission.feedback = feedback || "";
  submission.gradedAt = new Date();
  submission.gradedBy = req.user._id;
  await submission.save();

  res.json({ success: true, message: "Grade saved", data: { submission } });
});
