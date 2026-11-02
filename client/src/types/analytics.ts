export interface Counted { label: string; count: number }
export interface Analytics {
  generatedAt: string; range: number; term: { id: string; name: string } | null;
  enrolment?: { active: number; boarders: number; joinedLast90Days: number; boardingShare: number | null; byYearGroup: Counted[]; gender: { female: number; male: number }; admissions: { status: string; count: number }[]; boarding: { beds: number; occupied: number; occupancy: number | null } };
  attendance?: { days: number; rate: number | null; lateRate: number | null; marks: number; trend: { date: string; rate: number; total: number }[]; lowestClasses: Counted[] };
  results?: { term: string | null; average: number | null; passRate: number | null; assessed: number; subjects: Counted[] };
  staff?: { active: number; onLeave: number };
  fees?: { currency: string; term: string | null; billed: number; collected: number; outstanding: number; collectionRate: number | null; overdue: { count: number; amount: number }; monthly: { date: string; total: number }[]; owedByYearGroup: Counted[] };
}
