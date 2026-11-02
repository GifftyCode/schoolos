import { AlertTriangle, Bus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useOverview } from "./hooks";

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{label}</p><p className="mt-1 font-display text-2xl text-fg">{value}</p></CardContent></Card>
);

export function Overview({ onTrip }: { onTrip: (id: string) => void }) {
  const { data, isLoading, isError, error } = useOverview();
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3"><Stat label="Vehicles in service" value={data.vehicles} /><Stat label="Routes running" value={data.routes} /><Stat label="Children with a seat" value={data.seats} /></div>
      {data.needsAttention.length > 0 && <Alert type="warning" title="Routes that aren't fully set up">{data.needsAttention.map((r) => `${r.name} (no ${r.missing.join(", no ")})`).join("; ")}</Alert>}
      {data.expiring.length > 0 && (
        <section aria-labelledby="exp-h" className="space-y-2">
          <h2 id="exp-h" className="flex items-center gap-2 font-display text-lg font-medium text-fg"><AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" /> Needs renewing soon</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.expiring.slice(0, 6).map((i) => (
            <li key={`${i.id}-${i.what}`} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"><span className="text-fg">{i.what}<span className="block text-xs text-fg-subtle">{i.label} · {formatDay(i.date)}</span></span><Badge tone={i.daysLeft < 0 ? "danger" : "warning"} dot>{i.daysLeft < 0 ? `Expired ${-i.daysLeft} days ago` : i.daysLeft === 0 ? "Today" : `${i.daysLeft} days`}</Badge></li>
          ))}</ul></Card>
        </section>
      )}
      <section aria-labelledby="today-h" className="space-y-2">
        <h2 id="today-h" className="font-display text-lg font-medium text-fg">Today&apos;s trips</h2>
        {data.today.length === 0 ? <p className="text-sm text-fg-muted">No trips have been started today.</p> : (
          <Card className="p-0"><ul className="divide-y divide-line">{data.today.map((t) => (
            <li key={t.id}><button type="button" onClick={() => onTrip(t.id)} className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left text-sm hover:bg-sunken">
              <span className="flex items-center gap-2 text-fg"><Bus className="h-4 w-4" aria-hidden="true" />{t.route}, {t.direction === "morning" ? "morning" : "afternoon"}</span>
              <span className="flex items-center gap-3 text-fg-muted">{t.boarded} of {t.total}<Badge tone={t.status === "completed" ? "success" : "info"} dot>{t.status === "completed" ? "Finished" : "In progress"}</Badge></span>
            </button></li>
          ))}</ul></Card>
        )}
      </section>
    </div>
  );
}
