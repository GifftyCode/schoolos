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

/** Common Nigerian, British, IB and American grading scales. Boundaries are a sensible starting point; every school can edit them. */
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
    id: "gcse",
    label: "UK GCSE (9–1)",
    note: "The nine-point GCSE scale used in England. Real boundaries change by subject and exam series, so these percentages are a starting point.",
    bands: [
      b("9", 90, 100, "Top grade"), b("8", 80, 89, "Excellent"), b("7", 70, 79, "Very Good"),
      b("6", 60, 69, "Good"), b("5", 50, 59, "Strong Pass"), b("4", 40, 49, "Standard Pass"),
      b("3", 30, 39, "Below Standard"), b("2", 20, 29, "Limited"), b("1", 0, 19, "Minimal"),
    ],
  },
  {
    id: "a-level",
    label: "UK A-level (A*–E)",
    note: "Letter grades A* to E (U below that). Boundaries vary every series; adjust to match the exam board's.",
    bands: [
      b("A*", 90, 100, "Outstanding"), b("A", 80, 89, "Excellent"), b("B", 70, 79, "Very Good"),
      b("C", 60, 69, "Good"), b("D", 50, 59, "Satisfactory"), b("E", 40, 49, "Pass"), b("U", 0, 39, "Ungraded"),
    ],
  },
  {
    id: "ib",
    label: "International Baccalaureate (1–7)",
    note: "The seven-point IB subject scale. IB sets grade boundaries per subject and session, so treat these as indicative.",
    bands: [
      b("7", 85, 100, "Excellent"), b("6", 70, 84, "Very Good"), b("5", 58, 69, "Good"),
      b("4", 46, 57, "Satisfactory"), b("3", 34, 45, "Mediocre"), b("2", 20, 33, "Poor"), b("1", 0, 19, "Very Poor"),
    ],
  },
  {
    id: "us-letter",
    label: "US letter grades (A–F)",
    note: "The common American scale, with plus and minus grades. Schools differ on the cut-offs; adjust to your school's policy.",
    bands: [
      b("A+", 97, 100, "Outstanding"), b("A", 93, 96, "Excellent"), b("A-", 90, 92, "Excellent"),
      b("B+", 87, 89, "Very Good"), b("B", 83, 86, "Good"), b("B-", 80, 82, "Good"),
      b("C+", 77, 79, "Satisfactory"), b("C", 73, 76, "Satisfactory"), b("C-", 70, 72, "Satisfactory"),
      b("D+", 67, 69, "Passing"), b("D", 63, 66, "Passing"), b("D-", 60, 62, "Passing"), b("F", 0, 59, "Failing"),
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
