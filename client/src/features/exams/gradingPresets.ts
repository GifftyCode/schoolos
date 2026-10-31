export interface GradeBand {
  grade: string;
  minScore: number;
  maxScore: number;
  remark: string;
}

export interface GradingPreset {
  id: string;
  label: string;
  note: string;
  bands: GradeBand[];
}

const b = (grade: string, minScore: number, maxScore: number, remark: string): GradeBand => ({ grade, minScore, maxScore, remark });

/** Common Nigerian and British grading scales. Boundaries are a sensible starting point; every school can edit them. */
export const GRADING_PRESETS: GradingPreset[] = [
  {
    id: "waec",
    label: "WAEC / WASSCE (A1–F9)",
    note: "The nine-point West African Examinations Council scale, widely used in Nigerian secondary schools.",
    bands: [
      b("A1", 75, 100, "Excellent"), b("B2", 70, 74, "Very Good"), b("B3", 65, 69, "Good"),
      b("C4", 60, 64, "Credit"), b("C5", 55, 59, "Credit"), b("C6", 50, 54, "Credit"),
      b("D7", 45, 49, "Pass"), b("E8", 40, 44, "Pass"), b("F9", 0, 39, "Fail"),
    ],
  },
  {
    id: "igcse",
    label: "Cambridge IGCSE (A*–U)",
    note: "Letter grades A* to U. IGCSE boundaries vary by paper each series, so these percentages are indicative.",
    bands: [
      b("A*", 90, 100, "Outstanding"), b("A", 80, 89, "Excellent"), b("B", 70, 79, "Very Good"),
      b("C", 60, 69, "Good"), b("D", 50, 59, "Satisfactory"), b("E", 40, 49, "Fair"),
      b("F", 30, 39, "Limited"), b("G", 20, 29, "Very Limited"), b("U", 0, 19, "Ungraded"),
    ],
  },
  {
    id: "nigerian-af",
    label: "Nigerian A–F (primary and junior secondary)",
    note: "Five-point scale used in many Nigerian primary and junior secondary schools.",
    bands: [
      b("A", 70, 100, "Excellent"), b("B", 60, 69, "Very Good"), b("C", 50, 59, "Good"),
      b("D", 40, 49, "Fair"), b("F", 0, 39, "Fail"),
    ],
  },
];

/** True when no band overlaps another and the whole 0–100 range is covered. */
export function checkBands(bands: GradeBand[]): string | null {
  const sorted = [...bands].sort((a, c) => a.minScore - c.minScore);
  if (sorted.length === 0) return "Add at least one grade.";
  if (sorted[0]!.minScore > 0) return `Nothing covers 0–${sorted[0]!.minScore - 1}%.`;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (cur.minScore <= prev.maxScore) return `${prev.grade} and ${cur.grade} overlap.`;
    if (cur.minScore > Math.floor(prev.maxScore) + 1) return `Nothing covers ${Math.floor(prev.maxScore) + 1}–${cur.minScore - 1}%.`;
  }
  if (sorted[sorted.length - 1]!.maxScore < 100) return `Nothing covers ${Math.floor(sorted[sorted.length - 1]!.maxScore) + 1}–100%.`;
  return null;
}
