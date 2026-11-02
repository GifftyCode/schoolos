import { AlertTriangle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDay, formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useOverview } from "./hooks";

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{label}</p><p className="mt-1 font-display text-2xl text-fg">{value}</p></CardContent></Card>
);

export function Overview({ onTab }: { onTab: (tab: string) => void }) {
  const { data, isLoading, isError, error } = useOverview();
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Stock items" value={data.items} /><Stat label="Stock value" value={formatCurrency(data.stockValue)} /><Stat label="Assets tracked" value={data.assets.total} />
        <button type="button" onClick={() => onTab("requests")} className="text-left" aria-label={`${data.pendingRequests} requests waiting`}><Stat label="Requests waiting" value={data.pendingRequests} /></button>
      </div>
      {data.lowStock.length > 0 && (
        <section aria-labelledby="low-h" className="space-y-2">
          <h2 id="low-h" className="flex items-center gap-2 font-display text-lg font-medium text-fg"><AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" /> Running low</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.lowStock.map((i) => <li key={i.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span className="text-fg">{i.name}</span><span className="text-danger">{i.quantity} {i.unit} <span className="text-fg-subtle">(reorder at {i.reorderLevel})</span></span></li>)}</ul></Card>
        </section>
      )}
      {data.warrantyExpiring.length > 0 && (
        <section aria-labelledby="war-h" className="space-y-2">
          <h2 id="war-h" className="font-display text-lg font-medium text-fg">Warranties ending soon</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.warrantyExpiring.map((w) => <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"><span className="text-fg">{w.name} <span className="font-mono text-xs text-fg-subtle">{w.tag}</span></span><span className="flex items-center gap-2 text-fg-muted">{formatDay(w.date)}<Badge tone={w.daysLeft < 0 ? "danger" : "warning"} dot>{w.daysLeft < 0 ? "Ended" : `${w.daysLeft} days`}</Badge></span></li>)}</ul></Card>
        </section>
      )}
      <section aria-labelledby="rec-h" className="space-y-2">
        <h2 id="rec-h" className="font-display text-lg font-medium text-fg">Recent stock movements</h2>
        {data.recent.length === 0 ? <p className="text-sm text-fg-muted">Nothing has moved yet.</p> : (
          <Card className="p-0"><ul className="divide-y divide-line">{data.recent.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"><span className="text-fg"><span className={m.delta > 0 ? "font-medium text-success" : "font-medium text-danger"}>{m.delta > 0 ? "+" : ""}{m.delta}</span> {m.item}{m.to ? ` to ${m.to}` : ""}<span className="block text-xs text-fg-subtle">{formatDateTime(m.at)} · {m.by}</span></span><span className="text-fg-muted capitalize">{m.type}</span></li>)}</ul></Card>
        )}
      </section>
    </div>
  );
}
