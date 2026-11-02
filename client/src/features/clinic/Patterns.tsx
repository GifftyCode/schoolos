import { Alert } from "@/components/ui/Alert";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { OUTCOME_LABEL, type Outcome } from "@/types/clinic";
import { useClinicStats } from "./hooks";

export function Patterns() {
  const { data, isLoading, isError, error } = useClinicStats();
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const max = Math.max(1, ...data.perDay.map((d) => d.visits));
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Visits today</p><p className="mt-1 font-display text-2xl text-fg">{data.today}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Last {data.days} days</p><p className="mt-1 font-display text-2xl text-fg">{data.perDay.reduce((s, d) => s + d.visits, 0)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Sent home</p><p className="mt-1 font-display text-2xl text-fg">{data.outcomes.sent_home ?? 0}</p></CardContent></Card>
      </div>
      <section aria-labelledby="perday-h" className="space-y-2">
        <h2 id="perday-h" className="font-display text-lg font-medium text-fg">Visits per day</h2>
        {data.perDay.length === 0 ? <p className="text-sm text-fg-muted">No visits in this period.</p> : (
          <ul className="space-y-1.5" aria-label="Visits per day">{data.perDay.map((d) => (
            <li key={d.date} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-3 text-sm"><span className="text-fg-muted">{formatDay(d.date)}</span><span className="h-2.5 rounded-full bg-sunken"><span className="block h-2.5 rounded-full bg-accent" style={{ width: `${(d.visits / max) * 100}%` }} /></span><span className="text-right font-medium text-fg">{d.visits}</span></li>
          ))}</ul>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="cmp-h" className="space-y-2"><h2 id="cmp-h" className="font-display text-lg font-medium text-fg">Most common problems</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.complaints.map((c) => <li key={c.complaint} className="flex justify-between px-4 py-2.5 text-sm"><span className="capitalize text-fg">{c.complaint}</span><span className="text-fg-muted">{c.visits}</span></li>)}{data.complaints.length === 0 && <li className="px-4 py-3 text-sm text-fg-muted">Nothing yet.</li>}</ul></Card></section>
        <section aria-labelledby="freq-h" className="space-y-2"><h2 id="freq-h" className="font-display text-lg font-medium text-fg">Children who keep coming back</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.frequentVisitors.map((f) => <li key={f.student.id} className="flex justify-between px-4 py-2.5 text-sm"><span className="text-fg">{f.student.name} <span className="text-xs text-fg-subtle">{f.student.className}</span></span><span className="text-fg-muted">{f.visits} visits</span></li>)}{data.frequentVisitors.length === 0 && <li className="px-4 py-3 text-sm text-fg-muted">Nobody has visited three or more times.</li>}</ul></Card>
          <p className="text-xs text-fg-subtle">Three or more visits in {data.days} days can be a sign something else is going on. Consider talking to the family or form tutor.</p></section>
      </div>
      <p className="text-xs text-fg-subtle">Outcomes: {Object.entries(data.outcomes).map(([o, n]) => `${OUTCOME_LABEL[o as Outcome] ?? o} ${n}`).join(" · ") || "none yet"}</p>
    </div>
  );
}
