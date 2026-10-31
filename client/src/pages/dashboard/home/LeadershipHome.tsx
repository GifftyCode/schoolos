import { ArrowRight, ClipboardCheck, GraduationCap, Landmark, Users, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { StatTile } from "@/components/charts/StatTile";
import { LineAreaChart } from "@/components/charts/LineAreaChart";
import { RankedBars } from "@/components/charts/RankedBars";
import { formatCurrency, formatDate, formatNumber, formatPercent } from "@/lib/format";
import type { LeadershipDashboard } from "@/types/dashboard";
import { Panel, pipelineItems } from "./shared";

export function LeadershipHome({ data }: { data: LeadershipDashboard }) {
  const { students, staff, classes, attendance, studentsByYearGroup, admissions, finance } = data;
  // On weekends/holidays there is no register for today; show the latest one instead of a blank.
  const latest = attendance.today ?? attendance.trend[attendance.trend.length - 1] ?? null;
  const isToday = Boolean(attendance.today);

  return (
    <div className="space-y-6">
      {(data.awaitingModeration ?? 0) > 0 && (
        <Link
          to="/dashboard/exams"
          className="flex items-center justify-between gap-3 rounded-card border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning transition-colors hover:brightness-95"
        >
          <span>
            <strong>{data.awaitingModeration}</strong> set{data.awaitingModeration === 1 ? "" : "s"} of results {data.awaitingModeration === 1 ? "is" : "are"} waiting for your approval before families can see {data.awaitingModeration === 1 ? "it" : "them"}.
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium">Review <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Active students" value={formatNumber(students.active)} icon={Users} to="/dashboard/students"
          hint={`${formatNumber(staff.active)} staff · ${formatNumber(classes.active)} classes`} />
        <StatTile
          label={isToday ? "Attendance today" : "Latest attendance"}
          value={latest ? formatPercent(latest.rate) : "—"}
          icon={ClipboardCheck}
          to="/dashboard/attendance"
          tone={latest && latest.rate < 90 ? "warning" : "default"}
          hint={
            isToday
              ? `${classes.markedToday} of ${classes.active} registers marked`
              : latest
                ? `Register of ${formatDate(latest.date, { weekday: "short", day: "numeric", month: "short" })}`
                : "No registers yet"
          }
        />
        {finance ? (
          <>
            <StatTile label="Revenue this term" value={formatCurrency(finance.revenueThisTerm, finance.currency, { compact: true })}
              icon={Wallet} to="/dashboard/finance"
              hint={finance.collectionRate !== null ? `${formatPercent(finance.collectionRate)} of billed fees collected` : "No invoices issued yet"} />
            <StatTile label="Outstanding fees" value={formatCurrency(finance.outstanding, finance.currency, { compact: true })}
              icon={Landmark} to="/dashboard/finance" tone={finance.overdueInvoices ? "danger" : "default"}
              hint={finance.overdueInvoices ? `${formatNumber(finance.overdueInvoices)} overdue invoices` : "Nothing overdue"} />
          </>
        ) : (
          <>
            <StatTile label="Open applications" value={formatNumber(admissions.open)} icon={GraduationCap} to="/dashboard/admissions" hint="Currently in the pipeline" />
            <StatTile label="Staff on leave" value={formatNumber(staff.onLeave)} icon={Users} hint={`${formatNumber(staff.active)} active staff`} />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Attendance, last 14 days" description="Share of students present or late. Only days with registers appear." className="xl:col-span-2">
          <LineAreaChart
            seriesName="Attendance rate"
            height={300}
            data={attendance.trend.map((t) => ({ x: t.date, y: t.rate, note: `${formatNumber(t.total)} students marked` }))}
          />
        </Panel>
        <Panel title="Admissions pipeline" description={`${formatNumber(admissions.open)} applications in progress`}>
          <RankedBars stacked items={pipelineItems(admissions)} ariaLabel="Applications by stage" emptyText="No applications in progress." />
          <Link to="/dashboard/admissions" className="mt-5 inline-block text-sm font-medium text-accent-strong underline-offset-4 hover:underline">
            Open admissions
          </Link>
        </Panel>
      </div>

      <Panel title="Students by year group" description="Active students currently enrolled.">
        <RankedBars items={studentsByYearGroup} ariaLabel="Students by year group" emptyText="No students enrolled yet." />
      </Panel>
    </div>
  );
}
