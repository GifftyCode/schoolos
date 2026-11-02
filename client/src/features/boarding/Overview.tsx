import { AlertTriangle, BedDouble } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { SESSION_LABEL } from "@/types/boarding";
import { useOverview } from "./hooks";

const Stat = ({ label, value, warn }: { label: string; value: number; warn?: boolean }) => (
  <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{label}</p><p className={`mt-1 font-display text-2xl ${warn ? "text-danger" : "text-fg"}`}>{value}</p></CardContent></Card>
);

export function Overview({ onTab }: { onTab: (tab: string) => void }) {
  const { data, isLoading, isError, error } = useOverview();
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (data.houses.length === 0) return <EmptyState icon={BedDouble} headingLevel={2} title={data.manager ? "No boarding houses yet" : "You aren't a house parent"} description={data.manager ? "Add a house, its rooms and its house parents under Houses." : "When an administrator makes you a house parent, your house will appear here."} />;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <button type="button" className="text-left" onClick={() => onTab("exeats")} aria-label={`${data.pendingExeats} exeat requests waiting`}><Stat label="Exeat requests waiting" value={data.pendingExeats} /></button>
        <Stat label="Boarders away" value={data.away} />
        <Stat label="Overdue back" value={data.overdue} warn={data.overdue > 0} />
      </div>
      {data.overdue > 0 && <Alert type="warning" title="Children overdue back from an exeat"><button type="button" className="underline" onClick={() => onTab("exeats")}>See who</button></Alert>}
      <ul className="grid gap-4 md:grid-cols-2" aria-label="Houses">
        {data.houses.map((h) => (
          <li key={h.id}><Card><CardContent className="space-y-3 pt-6">
            <div className="flex items-start justify-between gap-2"><div><h2 className="font-display text-lg font-medium text-fg">{h.name}</h2><p className="text-xs capitalize text-fg-subtle">{h.gender === "mixed" ? "Mixed house" : `${h.gender}' house`}{h.houseParents.length ? ` · ${h.houseParents.map((p) => p.name).join(", ")}` : ""}</p></div>{h.away > 0 && <Badge tone="info" dot>{h.away} away</Badge>}</div>
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-sunken" role="img" aria-label={`${h.occupied} of ${h.beds} beds occupied`}><div className="h-2 rounded-full bg-accent" style={{ width: `${h.beds ? Math.min(100, (h.occupied / h.beds) * 100) : 0}%` }} /></div>
              <p className="text-sm text-fg-muted">{h.occupied} of {h.beds} beds in use · {h.free} free</p>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-fg-subtle">{h.rollsToday && h.rollsToday.length > 0 ? <>Today: {h.rollsToday.map((r) => `${SESSION_LABEL[r.session]} ${r.status === "completed" ? "done" : "started"}`).join(", ")}</> : <><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> No roll call yet today</>}</p>
          </CardContent></Card></li>
        ))}
      </ul>
    </div>
  );
}
