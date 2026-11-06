import { Link } from "react-router-dom";
import { useT } from "@/lib/i18n";
import {
  AlertCircle, BookOpenCheck, CalendarClock, CheckCircle2, ClipboardCheck, FileCheck2, GraduationCap,
  Landmark, Receipt, UserCog, Users, Wallet,
} from "lucide-react";
import { StatTile } from "@/components/charts/StatTile";
import { RankedBars } from "@/components/charts/RankedBars";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCurrency, formatDate, formatNumber, formatPercent } from "@/lib/format";
import type {
  AccountantDashboard, AdmissionsDashboardData, ChildSnapshot, HrDashboard, ParentDashboard,
  StudentDashboard, TeacherDashboard,
} from "@/types/dashboard";
import { MissedLessonsAlert, Panel, TodaysLessons, pipelineItems } from "./shared";

export function AccountantHome({ data }: { data: AccountantDashboard }) {
  const { finance: f, recentPayments } = data;
  const counts = f.invoiceCounts;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Revenue this term" value={formatCurrency(f.revenueThisTerm, f.currency, { compact: true })} icon={Wallet} to="/dashboard/finance" />
        <StatTile label="Outstanding fees" value={formatCurrency(f.outstanding, f.currency, { compact: true })} icon={Landmark} to="/dashboard/finance" />
        <StatTile label="Overdue invoices" value={formatNumber(f.overdueInvoices)} icon={AlertCircle} tone={f.overdueInvoices ? "danger" : "default"} hint={f.overdueInvoices ? "Needs follow-up" : "All caught up"} />
        <StatTile label="Collection rate" value={formatPercent(f.collectionRate)} icon={Receipt} hint="Of all fees billed" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        {counts && (
          <Panel title="Invoices by status">
            <RankedBars stacked ariaLabel="Invoices by status" items={[
              { label: "Unpaid", count: counts.unpaid }, { label: "Partially paid", count: counts.partiallyPaid },
              { label: "Overdue", count: counts.overdue }, { label: "Paid", count: counts.paid },
            ]} />
          </Panel>
        )}
        <Panel title="Recent payments" className="xl:col-span-2">
          {recentPayments.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {recentPayments.map((p) => (
                <li key={p._id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-fg">{p.student ?? "Student"}</p>
                    <p className="text-xs text-fg-subtle">{p.receiptNumber} · {formatDate(p.paidAt, { day: "numeric", month: "short", year: "numeric" })}</p>
                  </div>
                  <span className="font-semibold tabular-nums text-fg">{formatCurrency(p.amount, f.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function AdmissionsHome({ data }: { data: AdmissionsDashboardData }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Open applications" value={formatNumber(data.admissions.open)} icon={GraduationCap} to="/dashboard/admissions" hint="Currently in the pipeline" />
        {data.admissions.pipeline.filter((p) => ["submitted", "documents_required", "interview_scheduled"].includes(p.status)).map((p) => (
          <StatTile key={p.status} label={p.status === "submitted" ? "Awaiting review" : p.status === "documents_required" ? "Documents outstanding" : "Interviews scheduled"} value={formatNumber(p.count)} icon={p.status === "interview_scheduled" ? CalendarClock : FileCheck2} to="/dashboard/admissions" />
        ))}
      </div>
      <Panel title="Admissions pipeline" description="Applications by stage.">
        <RankedBars items={pipelineItems(data.admissions)} ariaLabel="Applications by stage" emptyText="No applications in progress." />
      </Panel>
    </div>
  );
}

export function HrHome({ data }: { data: HrDashboard }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Active staff" value={formatNumber(data.staff.active)} icon={UserCog} to="/dashboard/staff" />
        <StatTile label="On leave" value={formatNumber(data.staff.onLeave)} icon={CalendarClock} />
        <StatTile label="Inactive" value={formatNumber(data.staff.inactive)} icon={Users} />
      </div>
      <Panel title="Staff by department" description="Active and on-leave staff.">
        <RankedBars items={data.staffByDepartment} ariaLabel="Staff by department" emptyText="No staff added yet." />
      </Panel>
    </div>
  );
}

export function TeacherHome({ data }: { data: TeacherDashboard }) {
  const t = data.teacher;
  if (!t) {
    return (
      <Card><EmptyState icon={BookOpenCheck} title="No teaching profile yet" description="Ask the school office to link your staff profile and classes to your account." /></Card>
    );
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="My classes" value={formatNumber(t.classes)} icon={BookOpenCheck} to="/dashboard/classes" />
        <StatTile label="My students" value={formatNumber(t.students)} icon={Users} />
        <StatTile label="Submissions to grade" value={formatNumber(t.submissionsToGrade)} icon={FileCheck2} to="/dashboard/assignments" tone={t.submissionsToGrade ? "warning" : "default"} hint={t.submissionsToGrade ? "Waiting for your feedback" : "Nothing waiting"} />
        <StatTile label="Assignments due this week" value={formatNumber(t.assignmentsDueSoon)} icon={CalendarClock} to="/dashboard/assignments" />
      </div>
      <TodaysLessons lessons={t.lessonsToday} perspective="teacher" />
      {t.registers.length > 0 && (
        <Panel title="Today's registers" description="Classes where you are the class teacher.">
          <ul className="divide-y divide-line">
            {t.registers.map((r) => (
              <li key={r.classId} className="flex items-center justify-between gap-4 py-3">
                <span className="font-medium text-fg">{r.name}</span>
                {r.markedToday ? (
                  <Badge tone="success" dot>Marked</Badge>
                ) : (
                  <Button asChild size="sm"><Link to="/dashboard/attendance"><ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Mark register</Link></Button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function AssignmentList({ items }: { items: ChildSnapshot["upcomingAssignments"] }) {
  const t = useT();
  if (items.length === 0) {
    return <p className="flex items-center gap-2 text-sm text-fg-muted"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" /> {t("Nothing due in the next two weeks.")}</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((a) => (
        <li key={a._id} className="flex items-center justify-between gap-3 text-sm">
          <span className="truncate text-fg">{a.title}</span>
          <span className="shrink-0 text-xs text-fg-subtle">Due {formatDate(a.dueDate)}</span>
        </li>
      ))}
    </ul>
  );
}

export function ParentHome({ data }: { data: ParentDashboard }) {
  const t = useT();
  if (data.children.length === 0) {
    return (
      <Card>
        <EmptyState icon={Users} title="No children linked yet" description="Once a child is enrolled, their attendance, assignments and fees appear here."
          action={<Button asChild><Link to="/dashboard/admissions">{t("Start an application")}</Link></Button>} />
      </Card>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {data.children.map((c) => (
        <Card key={c._id}>
          <CardContent className="space-y-5">
            <div>
              <h2 className="font-display text-xl font-medium text-fg">{c.name}</h2>
              <p className="text-sm text-fg-muted">{c.className ?? t("Class not assigned")} · {c.studentId}</p>
            </div>
            <MissedLessonsAlert lessons={c.missedLessons ?? []} who="your child" />
            <div className="grid grid-cols-2 gap-4">
              <StatTile label="Attendance, 30 days" value={formatPercent(c.attendance.rate)} icon={ClipboardCheck} to="/dashboard/attendance"
                tone={c.attendance.rate !== null && c.attendance.rate < 90 ? "warning" : "default"}
                hint={c.attendance.total ? t("{absent} absent · {late} late", { absent: c.attendance.absent, late: c.attendance.late }) : "No registers yet"} />
              <StatTile label="Fees outstanding" value={formatCurrency(c.outstandingFees, data.currency, { compact: true })} icon={Wallet} to="/dashboard/fees"
                tone={c.outstandingFees > 0 ? "warning" : "success"} hint={c.outstandingFees > 0 ? "Review invoices" : "Fully paid"} />
            </div>
            {c.lessonsToday.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">{t("Today")}</h3>
                <ul className="space-y-1.5 text-sm">
                  {c.lessonsToday.map((l) => (
                    <li key={l.entryId} className="flex justify-between gap-3">
                      <span className="truncate text-fg">{l.subject}</span>
                      <span className="shrink-0 tabular-nums text-fg-subtle">{l.start}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">{t("Upcoming assignments")}</h3>
              <AssignmentList items={c.upcomingAssignments} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function StudentHome({ data }: { data: StudentDashboard }) {
  const s = data.student;
  if (!s) {
    return <Card><EmptyState icon={GraduationCap} title="Profile not found" description="Your student profile isn't linked to this account yet. Please contact the school office." /></Card>;
  }
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile label="Attendance, 30 days" value={formatPercent(s.attendance.rate)} icon={ClipboardCheck} to="/dashboard/attendance"
          hint={s.attendance.total ? `${s.attendance.absent} absent · ${s.attendance.late} late` : "No registers yet"} />
        <StatTile label="Class" value={s.className ?? "—"} icon={GraduationCap} />
        <StatTile label="Assignments due soon" value={formatNumber(s.upcomingAssignments.length)} icon={CalendarClock} to="/dashboard/assignments" />
      </div>
      <MissedLessonsAlert lessons={s.missedLessons ?? []} who="you" />
      <TodaysLessons lessons={s.lessonsToday} perspective="class" />
      <Panel title="Upcoming assignments" description="Not yet submitted, due in the next two weeks.">
        <AssignmentList items={s.upcomingAssignments} />
      </Panel>
    </div>
  );
}

export function GenericHome() {
  return (
    <Card>
      <EmptyState icon={GraduationCap} title="Welcome" description="Use the menu on the left to get to what you need." />
    </Card>
  );
}
