export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface LeaveType { id: string; label: string; paid: boolean; entitlement: number | null; backdateDays: number }

export interface LeaveBalance { label: string; paid: boolean; entitlement: number | null; used: number; pending: number; remaining: number | null }

export interface LeaveRequestItem {
  _id: string;
  type: string;
  typeLabel: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  reason: string;
  status: LeaveStatus;
  decisionNote: string;
  decidedAt: string | null;
  decidedBy: string | null;
  createdAt: string;
  staff?: { id: string; name: string; jobTitle: string; staffId: string };
  mine?: boolean;
}
