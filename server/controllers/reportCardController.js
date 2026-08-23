import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Attendance from "../models/Attendance.js";
import ReportCard from "../models/ReportCard.js";
import Student from "../models/Student.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent, isClassTeacherOf } from "../utils/studentAccess.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { getGradeForPercentage } from "../utils/grading.js";
import { ROLES } from "../utils/roles.js";

const LEADERSHIP_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

// Report cards are a whole-class-teacher artifact, same reasoning as the
// daily attendance register (Feature 4's patch) — the class/form teacher
// owns it, not every subject teacher. Controls both preview-before-publish
// access and who can edit comments/publish.
async function canManageReportCard(user, student) {
  if (LEADERSHIP_ROLES.includes(user.role)) return true;
  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    return isClassTeacherOf(user, student.class);
  }
  return false;
}

// GET /api/report-cards/:studentId?academicYearId=&termId=
export const getReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId)
    .populate("user", "firstName lastName")
    .populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);

  const { academicYearId, termId } = req.query;
  if (!academicYearId || !termId) throw ApiError.badRequest("academicYearId and termId are required");

  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const canManage = await canManageReportCard(req.user, student);
  const reportCardDoc = await ReportCard.findOne({ student: student._id, academicYearId, termId });
  const published = reportCardDoc?.published || false;

  const base = {
    student: {
      id: student._id, name: `${student.user.firstName} ${student.user.lastName}`,
      studentId: student.studentId, yearGroup: student.yearGroup,
    },
    academicYearLabel: year.label,
    termLabel: term.name,
    published,
    canEdit: canManage,
  };

  // Not published, and this viewer isn't allowed a preview (parent/student
  // before the class teacher publishes) — return the shell only.
  if (!published && !canManage) {
    return res.json({ success: true, data: base });
  }

  const assessments = await Assessment.find({ class: student.class, academicYearId, termId }).populate("subject", "name code");
  const results = await Result.find({ student: student._id, assessment: { $in: assessments.map((a) => a._id) } });
  const resultByAssessment = new Map(results.map((r) => [r.assessment.toString(), r]));

  const bySubject = new Map();
  for (const a of assessments) {
    const key = a.subject._id.toString();
    if (!bySubject.has(key)) {
      bySubject.set(key, { subjectId: a.subject._id, name: a.subject.name, code: a.subject.code, assessments: [] });
    }
    const result = resultByAssessment.get(a._id.toString());
    const percentage = result ? Math.round((result.score / a.maxScore) * 1000) / 10 : null;
    bySubject.get(key).assessments.push({
      name: a.name, type: a.type, maxScore: a.maxScore, weight: a.weight,
      score: result ? result.score : null, percentage, comment: result?.comment || "",
    });
  }

  const subjects = Array.from(bySubject.values())
    .map((s) => {
      const entered = s.assessments.filter((x) => x.percentage !== null);
      const totalWeight = entered.reduce((sum, x) => sum + x.weight, 0);
      const average = totalWeight > 0
        ? Math.round((entered.reduce((sum, x) => sum + x.percentage * x.weight, 0) / totalWeight) * 10) / 10
        : null;
      return {
        subjectId: s.subjectId, name: s.name, code: s.code, assessments: s.assessments,
        average, grade: getGradeForPercentage(average, settings.gradingBands),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const subjectsWithAverage = subjects.filter((s) => s.average !== null);
  const overallAverage = subjectsWithAverage.length > 0
    ? Math.round((subjectsWithAverage.reduce((sum, s) => sum + s.average, 0) / subjectsWithAverage.length) * 10) / 10
    : null;

  const attendanceRecords = await Attendance.find({
    student: student._id,
    date: { $gte: term.startDate, $lte: term.endDate },
  });

  res.json({
    success: true,
    data: {
      ...base,
      subjects,
      overallAverage,
      overallGrade: getGradeForPercentage(overallAverage, settings.gradingBands),
      attendance: buildAttendanceSummary(attendanceRecords),
      classTeacherComment: reportCardDoc?.classTeacherComment || "",
      principalComment: reportCardDoc?.principalComment || "",
      conduct: reportCardDoc?.conduct || "",
    },
  });
});

// PATCH /api/report-cards/:studentId — class teacher or leadership only
export const updateReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  if (!(await canManageReportCard(req.user, student))) {
    throw ApiError.forbidden("You do not manage this student's report card");
  }

  const { academicYearId, termId, classTeacherComment, principalComment, conduct } = req.body;
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const update = { academicYearLabel: year.label, termLabel: term.name };
  if (classTeacherComment !== undefined) update.classTeacherComment = classTeacherComment;
  if (principalComment !== undefined) update.principalComment = principalComment;
  if (conduct !== undefined) update.conduct = conduct;

  const reportCard = await ReportCard.findOneAndUpdate(
    { student: student._id, academicYearId, termId },
    { $set: update },
    { new: true, upsert: true }
  );

  res.json({ success: true, message: "Report card updated", data: { reportCard } });
});

// PATCH /api/report-cards/:studentId/publish
export const publishReportCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw ApiError.notFound("Student not found");
  if (!(await canManageReportCard(req.user, student))) {
    throw ApiError.forbidden("You do not manage this student's report card");
  }

  const { academicYearId, termId, published } = req.body;
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(academicYearId);
  if (!year) throw ApiError.badRequest("Academic year not found");
  const term = year.terms.id(termId);
  if (!term) throw ApiError.badRequest("Term not found");

  const reportCard = await ReportCard.findOneAndUpdate(
    { student: student._id, academicYearId, termId },
    {
      $set: {
        academicYearLabel: year.label, termLabel: term.name,
        published, publishedAt: published ? new Date() : null,
        publishedBy: published ? req.user._id : null,
      },
    },
    { new: true, upsert: true }
  );

  res.json({
    success: true,
    message: published ? "Report card published" : "Report card unpublished",
    data: { reportCard },
  });
});
