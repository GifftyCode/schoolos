import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanManageAssessment, assertAssessmentEditable } from "./assessmentController.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { getGradeForPercentage } from "../utils/grading.js";

// POST /api/assessments/:id/results — bulk enter/update scores for a class
export const enterResults = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  await assertCanManageAssessment(req.user, assessment);
  assertAssessmentEditable(req.user, assessment);

  const { entries } = req.body;

  const overMax = entries.find((e) => e.score > assessment.maxScore);
  if (overMax) {
    throw ApiError.badRequest(`Score cannot exceed the maximum of ${assessment.maxScore}`);
  }

  const studentIds = entries.map((e) => e.studentId);
  const validCount = await Student.countDocuments({ _id: { $in: studentIds }, class: assessment.class });
  if (validCount !== studentIds.length) {
    throw ApiError.badRequest("One or more students are not currently in this class — refresh and try again");
  }

  const ops = entries.map((e) => ({
    updateOne: {
      filter: { assessment: assessment._id, student: e.studentId },
      update: {
        $set: { score: e.score, comment: e.comment || "", gradedBy: req.user._id, gradedAt: new Date() },
      },
      upsert: true,
    },
  }));
  await Result.bulkWrite(ops);

  const saved = await Result.find({ assessment: assessment._id });
  res.json({ success: true, message: "Results saved", data: { entries: saved } });
});

// GET /api/assessments/:id/results — roster merged with existing scores +
// live class rank, for the entry/review screen
export const getResultsSheet = asyncHandler(async (req, res) => {
  const assessment = await Assessment.findById(req.params.id);
  if (!assessment) throw ApiError.notFound("Assessment not found");
  await assertCanManageAssessment(req.user, assessment);

  const [students, results] = await Promise.all([
    Student.find({ class: assessment.class, status: "active" }).populate("user", "firstName lastName").sort({ "user.lastName": 1 }),
    Result.find({ assessment: assessment._id }),
  ]);

  const byStudent = new Map(results.map((r) => [r.student.toString(), r]));

  // Rank by score, ties share a rank (1,1,3 not 1,1,2) — standard competition ranking.
  const ranked = [...results].sort((a, b) => b.score - a.score);
  const rankByStudent = new Map();
  ranked.forEach((r, i) => {
    const rank = i > 0 && ranked[i - 1].score === r.score ? rankByStudent.get(ranked[i - 1].student.toString()) : i + 1;
    rankByStudent.set(r.student.toString(), rank);
  });

  const sheet = students.map((s) => {
    const result = byStudent.get(s._id.toString());
    return {
      studentId: s._id,
      studentCode: s.studentId,
      name: `${s.user.firstName} ${s.user.lastName}`,
      score: result?.score ?? null,
      comment: result?.comment || "",
      rank: result ? rankByStudent.get(s._id.toString()) : null,
    };
  });

  res.json({
    success: true,
    data: {
      sheet, maxScore: assessment.maxScore, totalStudents: students.length,
      status: assessment.status, moderationNote: assessment.moderationNote || "",
    },
  });
});

// GET /api/assessments/results/student/:studentId?academicYearId=&termId=&subjectId=
export const getStudentResults = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);

  const { academicYearId, termId, subjectId } = req.query;
  const assessmentFilter = { class: student.class };
  // Students and parents only ever see approved results; staff see everything, flagged by status.
  if (req.user.role === "student" || req.user.role === "parent") assessmentFilter.status = "published";
  if (academicYearId) assessmentFilter.academicYearId = academicYearId;
  if (termId) assessmentFilter.termId = termId;
  if (subjectId) assessmentFilter.subject = subjectId;

  const assessments = await Assessment.find(assessmentFilter).populate("subject", "name code");
  const assessmentIds = assessments.map((a) => a._id);

  const results = await Result.find({ student: student._id, assessment: { $in: assessmentIds } });
  const resultByAssessment = new Map(results.map((r) => [r.assessment.toString(), r]));

  const settings = await SchoolSettings.getSettings();

  const items = assessments
    .map((a) => {
      const result = resultByAssessment.get(a._id.toString());
      if (!result) return null;
      const percentage = Math.round((result.score / a.maxScore) * 1000) / 10;
      return {
        assessmentId: a._id,
        name: a.name,
        type: a.type,
        subject: { id: a.subject._id, name: a.subject.name, code: a.subject.code },
        termLabel: a.termLabel,
        date: a.date,
        status: a.status,
        score: result.score,
        maxScore: a.maxScore,
        percentage,
        grade: getGradeForPercentage(percentage, settings.gradingBands),
        comment: result.comment,
      };
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json({
    success: true,
    data: {
      student: { id: student._id, name: `${student.user.firstName} ${student.user.lastName}`, studentId: student.studentId },
      items,
    },
  });
});

// GET /api/assessments/results/me
export const getMyResults = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ user: req.user._id });
  if (!student) throw ApiError.notFound("No student profile is linked to this account");
  req.params.studentId = student._id.toString();
  return getStudentResults(req, res);
});
