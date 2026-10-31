import { getGradeForPercentage } from "./grading.js";

const round1 = (n) => Math.round(n * 10) / 10;

export const toPercentage = (score, maxScore) => round1((score / maxScore) * 100);

/**
 * Per-subject weighted averages for one student.
 * `assessments` are populated ({ _id, subject:{_id,name,code}, name, type, maxScore, weight }),
 * `scoreByAssessment` maps assessment id → score. Only assessments the student has a mark for
 * count toward the average, and the average is normalised by the weight actually entered.
 */
export function subjectAverages(assessments, scoreByAssessment, gradingBands) {
  const bySubject = new Map();
  for (const a of assessments) {
    const key = String(a.subject._id);
    if (!bySubject.has(key)) bySubject.set(key, { subjectId: a.subject._id, name: a.subject.name, code: a.subject.code, assessments: [] });
    const entry = scoreByAssessment.get(String(a._id));
    bySubject.get(key).assessments.push({
      name: a.name, type: a.type, maxScore: a.maxScore, weight: a.weight,
      score: entry?.score ?? null,
      percentage: entry ? toPercentage(entry.score, a.maxScore) : null,
      comment: entry?.comment || "",
    });
  }

  const subjects = [...bySubject.values()]
    .map((s) => {
      const entered = s.assessments.filter((x) => x.percentage !== null);
      const totalWeight = entered.reduce((sum, x) => sum + x.weight, 0);
      const average = totalWeight > 0 ? round1(entered.reduce((sum, x) => sum + x.percentage * x.weight, 0) / totalWeight) : null;
      const grade = getGradeForPercentage(average, gradingBands);
      return { ...s, average, grade };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { subjects, overallAverage: overallOf(subjects) };
}

export function overallOf(subjects) {
  const scored = subjects.filter((s) => s.average !== null);
  return scored.length ? round1(scored.reduce((sum, s) => sum + s.average, 0) / scored.length) : null;
}

/**
 * Standard competition ranking over overall averages (ties share a position: 1, 1, 3).
 * Students without an average are not ranked.
 */
export function rankStudents(averageByStudent) {
  const ranked = [...averageByStudent.entries()].filter(([, avg]) => avg !== null).sort((a, b) => b[1] - a[1]);
  const position = new Map();
  ranked.forEach(([id, avg], i) => {
    position.set(id, i > 0 && ranked[i - 1][1] === avg ? position.get(ranked[i - 1][0]) : i + 1);
  });
  return { position, ranked: ranked.length };
}

/** "1st", "2nd", "3rd", "11th", "22nd" */
export function ordinal(n) {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${suffix}`;
}
