import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import Attendance from "../models/Attendance.js";
import Student from "../models/Student.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { overallOf, rankStudents, subjectAverages } from "../utils/reportCardMath.js";
import { getGradeForPercentage } from "../utils/grading.js";

/**
 * Everything a report card shows for one student and term, computed live from
 * the source records (never cached, so it can't drift).
 *
 * Only APPROVED (published) assessments count: a mark that hasn't been moderated
 * must never leak into a report card. `pendingAssessments` tells staff how many
 * are still waiting, so they know the card isn't final.
 */
export async function computeReportCard({ student, year, term, settings }) {
  const termFilter = { class: student.class, academicYearId: year._id, termId: term._id };
  const [published, pending] = await Promise.all([
    Assessment.find({ ...termFilter, status: "published" }).populate("subject", "name code"),
    Assessment.countDocuments({ ...termFilter, status: { $ne: "published" } }),
  ]);

  // Results for the whole class, so we can rank this student among classmates.
  const [classmates, results, attendanceRecords] = await Promise.all([
    Student.find({ class: student.class, status: "active" }).select("_id"),
    Result.find({ assessment: { $in: published.map((a) => a._id) } }),
    Attendance.find({ student: student._id, date: { $gte: term.startDate, $lte: term.endDate } }),
  ]);

  const scoresByStudent = new Map();
  for (const r of results) {
    const key = String(r.student);
    if (!scoresByStudent.has(key)) scoresByStudent.set(key, new Map());
    scoresByStudent.get(key).set(String(r.assessment), r);
  }

  const mine = subjectAverages(published, scoresByStudent.get(String(student._id)) ?? new Map(), settings.gradingBands);

  const averages = new Map();
  for (const c of classmates) {
    const { subjects } = subjectAverages(published, scoresByStudent.get(String(c._id)) ?? new Map(), settings.gradingBands);
    averages.set(String(c._id), overallOf(subjects));
  }
  const { position, ranked } = rankStudents(averages);

  return {
    subjects: mine.subjects,
    overallAverage: mine.overallAverage,
    overallGrade: getGradeForPercentage(mine.overallAverage, settings.gradingBands),
    position: position.get(String(student._id)) ?? null,
    classSize: classmates.length,
    rankedStudents: ranked,
    attendance: buildAttendanceSummary(attendanceRecords),
    pendingAssessments: pending,
  };
}
