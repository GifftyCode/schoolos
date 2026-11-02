export type RunStatus = "draft" | "approved" | "paid";

export interface PayrollTotals { gross: number; deductions: number; net: number; paye: number; pension: number; employerPension: number; headcount: number }

export interface PayrollLine {
  staff: string; name: string; staffId: string; jobTitle: string;
  basic: number; housing: number; transport: number; allowances: { name: string; amount: number }[]; extraEarnings: number; gross: number;
  unpaidDays: number; unpaidLeave: number; pension: number; nhf: number; paye: number; otherDeductions: number; deductions: number; net: number; employerPension: number;
  adjustments: { label: string; amount: number }[]; hasBank: boolean; bankLast4: string | null;
}

export interface PayrollRun {
  _id: string; period: string; status: RunStatus; workingDays: number; totals: PayrollTotals; skipped: { staff: string; name: string; reason: string }[];
  createdAt: string; approvedAt: string | null; paidAt: string | null; paymentReference: string | null; lines?: PayrollLine[];
}

export interface StaffPayRow { id: string; staffId: string; name: string; jobTitle: string; department: string; monthly: number | null; effectiveFrom: string | null; hasBank: boolean; nhf: boolean }

export interface Compensation {
  _id: string; effectiveFrom: string; basic: number; housing: number; transport: number; allowances: { name: string; amount: number }[]; annualRent: number; note?: string;
  createdBy?: { firstName: string; lastName: string };
}

export interface PayrollProfile { bankName?: string; accountNumber?: string; accountName?: string; pfa?: string; rsaPin?: string; tin?: string; nhf?: boolean }

export interface PayrollSettings {
  bands: { upTo: number | null; rate: number }[];
  pensionEmployeeRate: number; pensionEmployerRate: number; nhfRate: number; rentReliefRate: number; rentReliefCap: number;
}

export interface Payslip { period: string; status: RunStatus; paidAt: string | null; gross: number; deductions: number; net: number }
