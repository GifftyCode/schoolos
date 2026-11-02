import { useState, type ReactNode } from "react";
import { BedDouble, ClipboardCheck, GraduationCap, Landmark, TrendingUp, Users, Wallet } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineAreaChart } from "@/components/charts/LineAreaChart";
import { RankedBars } from "@/components/charts/RankedBars";
import { SplitBar } from "@/components/charts/SplitBar";
import { StatTile } from "@/components/charts/StatTile";
import { Panel } from "@/pages/dashboard/home/shared";
import { formatCurrency, formatDate, formatNumber, formatPercent } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { cn } from "@/lib/cn";
import { useAnalytics } from "./hooks";

const RANGES = [{ days: 30, label: "30 days" }, { days: 90, label: "90 days" }, { days: 180, label: "6 months" }];
const STATUS: Record<string, string> = { submitted: "Submitted", under_review: "Under review", documents_required: "Documents needed", interview_scheduled: "Interview set", assessment_scheduled: "Assessment set", accepted: "Accepted", waitlisted: "Waitlisted" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (<section aria-labelledby={`h-${title}`} className="space-y-4"><h2 id={`h-${title}`} className="font-display text-xl font-medium text-fg">{title}</h2>{children}</section>);
}

export function Insights() {
  const [days, setDays] = useState(30);
  const { data, isLoading, isError, error, isFetching } = useAnalytics(days);
  if (isLoading) return (<div role="status" aria-label="Loading insights" className="space-y-6"><div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-72" /></div>);
  if (isError || !data) return <Alert type="error" title="We couldn't load the insights">{getErrorMessage(error)}</Alert>;
  const { enrolment: e, attendance: a, results: r, fees: f, staff } = data;
  const money = (n: number) => formatCurrency(n, f?.currency);
  const compact = (n: number) => formatCurrency(n, f?.currency, { compact: true });

  return (
    <div className={cn("space-y-10 transition-opacity", isFetching && "opacity-70")} aria-busy={isFetching}>
      {a && (
        <div className="flex flex-wrap items-center gap-3">
          <span id="range-label" className="text-sm text-fg-muted">Attendance period</span>
          <div role="group" aria-labelledby="range-label" className="inline-flex rounded-control border border-line bg-surface p-0.5">
            {RANGES.map((x) => (
              <button key={x.days} type="button" aria-pressed={days === x.days} onClick={() => setDays(x.days)}
                className={cn("rounded-[6px] px-3 py-1.5 text-sm font-medium transition-colors", days === x.days ? "bg-primary text-primary-fg shadow-soft" : "text-fg-muted hover:text-fg")}>{x.label}</button>
            ))}
          </div>
          {data.term && <span className="text-sm text-fg-subtle">Fees and results are for {data.term.name}.</span>}
        </div>
      )}

      {e && (
        <Section title="Students">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="Active students" value={formatNumber(e.active)} icon={Users} to="/dashboard/students" hint={`${formatNumber(e.joinedLast90Days)} joined in 90 days`} />
            <StatTile label="Boarders" value={formatNumber(e.boarders)} icon={BedDouble} to="/dashboard/boarding" hint={`${formatPercent(e.boardingShare)} of students`} />
            <StatTile label="Bed occupancy" value={formatPercent(e.boarding.occupancy)} icon={BedDouble} hint={`${formatNumber(e.boarding.occupied)} of ${formatNumber(e.boarding.beds)} beds`} />
            <StatTile label="Staff" value={formatNumber(staff?.active ?? 0)} icon={Users} to="/dashboard/staff" hint={`${formatNumber(staff?.onLeave ?? 0)} on leave`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Students by year group" description="Active students only."><RankedBars ariaLabel="Students by year group" items={e.byYearGroup} emptyText="No students enrolled yet." /></Panel>
            <Panel title="Admissions pipeline" description="Applications still moving through."><RankedBars ariaLabel="Admissions pipeline" items={e.admissions.map((x) => ({ label: STATUS[x.status] ?? x.status, count: x.count }))} emptyText="No open applications." /></Panel>
          </div>
        </Section>
      )}

      {a && (
        <Section title="Attendance">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="Attendance rate" value={formatPercent(a.rate)} icon={ClipboardCheck} to="/dashboard/attendance" tone={a.rate !== null && a.rate < 90 ? "warning" : "default"} hint={`Last ${a.days} days`} />
            <StatTile label="Late arrivals" value={formatPercent(a.lateRate)} icon={ClipboardCheck} hint={`${formatNumber(a.marks)} marks recorded`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Attendance over time" description="Days without a register are left out, not shown as zero." className="lg:col-span-2">
              <LineAreaChart seriesName="Attendance rate" data={a.trend.map((t) => ({ x: t.date, y: t.rate, note: `${formatNumber(t.total)} students marked` }))} />
            </Panel>
            <Panel title="Lowest attendance" description="Classes needing a conversation."><RankedBars stacked ariaLabel="Classes with the lowest attendance" items={a.lowestClasses} formatValue={(n) => `${n}%`} emptyText="No registers in this period." /></Panel>
          </div>
        </Section>
      )}

      {r && (
        <Section title="Results">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="Average score" value={r.average === null ? "—" : `${r.average}%`} icon={GraduationCap} to="/dashboard/exams" hint={r.term ? `${r.term}, published results` : "No published results"} />
            <StatTile label="Pass rate" value={formatPercent(r.passRate)} icon={TrendingUp} hint={`${formatNumber(r.assessed)} scores · pass is 50%`} />
          </div>
          <Panel title="Average score by subject" description="Published results only. Unpublished work never shows here.">
            <RankedBars ariaLabel="Average score by subject" items={r.subjects} formatValue={(n) => `${n}%`} emptyText="No published results this term yet." />
          </Panel>
        </Section>
      )}

      {f && (
        <Section title="Fees">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="Collection rate" value={formatPercent(f.collectionRate)} icon={Wallet} to="/dashboard/finance" tone={f.collectionRate !== null && f.collectionRate < 70 ? "warning" : "default"} hint={f.term ?? undefined} />
            <StatTile label="Collected" value={money(f.collected)} icon={Landmark} hint={`of ${money(f.billed)} billed`} />
            <StatTile label="Outstanding" value={money(f.outstanding)} icon={Wallet} hint={f.term ?? undefined} />
            <StatTile label="Overdue" value={money(f.overdue.amount)} icon={Wallet} tone={f.overdue.count ? "danger" : "default"} hint={`${formatNumber(f.overdue.count)} invoice${f.overdue.count === 1 ? "" : "s"} past due`} />
          </div>
          <Panel title={`Collected against billed${f.term ? `, ${f.term}` : ""}`}><SplitBar ariaLabel="Fees collected against outstanding" format={money} segments={[{ label: "Collected", value: f.collected, tone: "primary" }, { label: "Outstanding", value: f.outstanding, tone: "muted" }]} /></Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Fees received per month" description="After refunds. Last six months."><ColumnChart ariaLabel="Fees received per month" items={f.monthly.map((m) => ({ label: formatDate(m.date, { month: "short" }), value: m.total, note: formatDate(m.date, { month: "long", year: "numeric" }) }))} formatValue={money} formatTick={compact} emptyText="No payments in the last six months." /></Panel>
            <Panel title="Who owes most" description="Unpaid balances by year group."><RankedBars stacked ariaLabel="Unpaid fees by year group" items={f.owedByYearGroup} formatValue={compact} emptyText="Nothing outstanding." /></Panel>
          </div>
        </Section>
      )}
      <p className="text-xs text-fg-subtle">Updated {formatDate(data.generatedAt, { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}. Figures refresh every minute.</p>
    </div>
  );
}
