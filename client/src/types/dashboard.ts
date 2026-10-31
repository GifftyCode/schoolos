import type { CalendarEvent } from "@/types/calendar";

export interface TrendPoint {
  date: string;
  rate: number;
  total: number;
}
export interface LabelCount {
  label: string;
  count: number;
}
export interface PipelineRow {
  status: string;
  count: number;
}
export interface AdmissionsBlock {
  pipeline: PipelineRow[];
  open: number;
}
export interface FinanceBlock {
  currency: string;
  revenueThisTerm: number;
  outstanding: number;
  overdueInvoices: number;
  collectionRate: number | null;
  totalRevenue?: number;
  invoiceCounts?: { unpaid: number; partiallyPaid: number; paid: number; cancelled: number; overdue: number };
}
export interface TodayLesson {
  entryId: string;
  start: string;
  end: string;
  period: string;
  subject: string;
  className: string;
  room: string | null;
  teacher: string | null;
  covered: boolean;
}
export interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number | null;
}
export interface ChildSnapshot {
  attendance: AttendanceSummary;
  lessonsToday: TodayLesson[];
  /** Lessons missed in the last 7 days while the student was in school. */
  missedLessons: { date: string; subject: string; period: string | null; startTime: string | null }[];
  outstandingFees: number;
  upcomingAssignments: { _id: string; title: string; dueDate: string }[];
}

export interface LeadershipDashboard {
  kind: "leadership";
  students: { active: number };
  staff: { active: number; onLeave: number };
  classes: { active: number; markedToday: number };
  attendance: { today: TrendPoint | null; trend: TrendPoint[] };
  studentsByYearGroup: LabelCount[];
  admissions: AdmissionsBlock;
  /** Assessments teachers submitted that are waiting for approval. */
  awaitingModeration?: number;
  finance?: FinanceBlock;
}
export interface AccountantDashboard {
  kind: "accountant";
  finance: FinanceBlock;
  recentPayments: { _id: string; receiptNumber: string; amount: number; paidAt: string; student: string | null }[];
}
export interface AdmissionsDashboardData {
  kind: "admissions";
  admissions: AdmissionsBlock;
}
export interface HrDashboard {
  kind: "hr";
  staff: { active: number; onLeave: number; inactive: number };
  staffByDepartment: LabelCount[];
}
export interface TeacherDashboard {
  kind: "teacher";
  teacher: null | {
    lessonsToday: TodayLesson[];
    classes: number;
    students: number;
    submissionsToGrade: number;
    assignmentsDueSoon: number;
    registers: { classId: string; name: string; markedToday: boolean }[];
  };
}
export interface ParentDashboard {
  kind: "parent";
  currency: string;
  children: ({ _id: string; name: string; studentId: string; className: string | null } & ChildSnapshot)[];
}
export interface StudentDashboard {
  kind: "student";
  student: null | ({ name: string; className: string | null } & ChildSnapshot);
}
export interface GenericDashboard {
  kind: "generic";
}

export type DashboardData = (
  | LeadershipDashboard
  | AccountantDashboard
  | AdmissionsDashboardData
  | HrDashboard
  | TeacherDashboard
  | ParentDashboard
  | StudentDashboard
  | GenericDashboard
) & { generatedAt: string; upcomingEvents?: CalendarEvent[] };
