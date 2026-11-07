export type ScholarshipCategory = "academic" | "sports" | "arts" | "need" | "sibling" | "staff_child" | "sponsored" | "other";
export type ScholarshipStatus = "active" | "suspended" | "ended";
export type FeeCategory = "tuition" | "boarding" | "transport" | "meals" | "activity" | "examination" | "registration" | "other";

export interface Scholarship {
  _id: string; name: string; category: ScholarshipCategory; kind: "percent" | "fixed"; value: number; covers: FeeCategory[]; capPerInvoice: number | null;
  status: ScholarshipStatus; academicYearId: string; academicYearLabel: string; termIds: string[]; conditions: string; reviewDate: string | null;
  totalApplied: number; invoices: number; sponsor?: string; notes?: string;
  student?: { id: string; name: string; studentId: string; className: string };
}

export interface ScholarshipSummary { awards: number; active: number; totalApplied: number; reviewsDue: number; byCategory: { category: ScholarshipCategory; awards: number; active: number; applied: number }[] }

export interface AwardInput {
  studentId: string; academicYearId: string; name: string; category: ScholarshipCategory; sponsor?: string; kind: "percent" | "fixed"; value: number;
  covers: FeeCategory[]; capPerInvoice?: number | null; termIds: string[]; conditions?: string; reviewDate?: string | null; notes?: string; applyNow: boolean;
}
