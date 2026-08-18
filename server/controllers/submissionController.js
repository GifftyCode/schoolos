import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanManageAssignment } from "./assignmentController.js";

// POST /api/assignments/:id/submissions — student submits/resubmits their own work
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

  const existing = await Submission.findOne({ assignment: assignment._id, student: student._id });
  if (existing && existing.score !== null) {
    throw ApiError.badRequest("This submission has already been graded and can no longer be changed");
  }

  const { content, resourceUrl } = req.body;
  let submission;
  if (existing) {
    existing.content = content || "";
    existing.resourceUrl = resourceUrl || "";
    existing.submittedAt = new Date();
    existing.isLate = isLate;
    submission = await existing.save();
  } else {
    submission = await Submission.create({
      assignment: assignment._id, student: student._id,
      content: content || "", resourceUrl: resourceUrl || "", isLate,
    });
  }

  res.status(existing ? 200 : 201).json({
    success: true,
    message: isLate ? "Submitted late" : "Submitted",
    data: { submission },
  });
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
