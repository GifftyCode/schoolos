import { HeartPulse } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDateTime, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { OUTCOME_LABEL } from "@/types/clinic";
import { useMyChildrenHealth } from "./hooks";

/** What the school clinic has done for a parent's children. */
export function HealthFamily() {
  const { data, isLoading, isError, error } = useMyChildrenHealth();
  if (isLoading) return <Skeleton className="h-56" />;
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (!data || data.length === 0) return <EmptyState icon={HeartPulse} headingLevel={2} title="No children linked yet" />;
  return (
    <div className="space-y-10">
      {data.map((c) => (
        <section key={c.student.id} aria-label={c.student.name} className="space-y-4">
          <h2 className="font-display text-xl font-medium text-fg">{c.student.name}</h2>
          <div className="space-y-2">
            <h3 className="font-display text-base font-medium text-fg">Sick bay visits</h3>
            {c.visits.length === 0 ? <p className="text-sm text-fg-muted">No visits to the sick bay. You&apos;ll be notified if {c.student.name.split(" ")[0]} is ever treated.</p> : (
              <Card className="p-0"><ul className="divide-y divide-line" aria-label={`Visits for ${c.student.name}`}>{c.visits.map((v) => (
                <li key={v._id} className="space-y-1 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-fg">{v.complaint}</span><Badge tone={v.outcome === "emergency" ? "danger" : v.outcome === "sent_home" || v.outcome === "referred" ? "warning" : "neutral"}>{OUTCOME_LABEL[v.outcome]}</Badge></div>
                  <p className="text-xs text-fg-subtle">{formatDateTime(v.visitedAt)}{v.temperature ? ` · ${v.temperature}°C` : ""}</p>
                  {v.treatment && <p className="text-fg-muted">{v.treatment}</p>}
                  {v.medications.length > 0 && <p className="text-fg-muted">Given: {v.medications.map((m) => `${m.name}${m.dose ? ` ${m.dose}` : ""}`).join(", ")}</p>}
                  {v.followUpDate && <p className="text-fg-muted">Follow-up: {formatDay(v.followUpDate)}</p>}
                </li>
              ))}</ul></Card>
            )}
          </div>
          {c.immunisations.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-display text-base font-medium text-fg">Vaccinations on record</h3>
              <Card className="p-0"><ul className="divide-y divide-line">{c.immunisations.map((i) => <li key={i._id} className="flex justify-between px-4 py-2.5 text-sm"><span className="text-fg">{i.vaccine}{i.dose ? ` (dose ${i.dose})` : ""}</span><span className="text-fg-muted">{formatDay(i.dateGiven)}</span></li>)}</ul></Card>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
