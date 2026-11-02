import { Bus, Phone } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { EntryStatus, FamilyChild } from "@/types/transport";
import { useFamily } from "./hooks";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
const TONE: Record<EntryStatus, BadgeTone> = { pending: "neutral", boarded: "success", absent: "danger", dropped: "success" };

const label = (direction: string, status: EntryStatus) => {
  if (status === "pending") return direction === "morning" ? "Not picked up yet" : "Not on the bus yet";
  if (status === "boarded") return direction === "morning" ? "On the bus" : "On the bus home";
  if (status === "dropped") return "Dropped off";
  return direction === "morning" ? "Wasn't at the stop" : "Not travelling";
};

function Journey({ child }: { child: FamilyChild }) {
  const trips = [...child.today].sort((a, b) => (a.direction === "morning" ? -1 : 1) - (b.direction === "morning" ? -1 : 1));
  return (
    <div className="space-y-3">
      <h3 className="font-display text-base font-medium text-fg">Today</h3>
      {trips.length === 0 ? <p className="text-sm text-fg-muted">No journey recorded yet today. You'll get a notification when {child.student.name.split(" ")[0]} boards.</p> : (
        <ul className="space-y-2" aria-label={`Today's journeys for ${child.student.name}`}>
          {trips.map((t) => (
            <li key={t.direction} className="flex items-center justify-between gap-3 rounded-control border border-line px-4 py-3 text-sm">
              <span className="font-medium text-fg">{t.direction === "morning" ? "Morning, to school" : "Afternoon, home"}<span className="block text-xs font-normal text-fg-subtle">{t.stopName}{t.at ? ` · ${time(t.at)}` : ""}</span></span>
              <Badge tone={TONE[t.status]} dot>{label(t.direction, t.status)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChildCard({ child }: { child: FamilyChild }) {
  const r = child.route;
  return (
    <section aria-label={child.student.name} className="space-y-4">
      <h2 className="font-display text-xl font-medium text-fg">{child.student.name}</h2>
      {!r ? <Alert type="info">{child.student.name.split(" ")[0]} doesn&apos;t have a seat on a school bus. If you&apos;d like one, please ask the school office.</Alert> : (
        <>
          <Card><CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Route and stop</p>
              <p className="mt-1 font-medium text-fg">{r.name}</p>
              <p className="text-sm text-fg-muted">{r.stop.name}</p>
              <p className="mt-1 text-sm text-fg-muted">{r.stop.pickupTime && <>Morning pick-up around <strong className="text-fg">{r.stop.pickupTime}</strong></>}{r.stop.pickupTime && r.stop.dropoffTime && " · "}{r.stop.dropoffTime && <>afternoon drop-off around <strong className="text-fg">{r.stop.dropoffTime}</strong></>}</p>
              {r.direction !== "both" && <p className="mt-1 text-xs text-fg-subtle">{r.direction === "morning" ? "Mornings only" : "Afternoons only"}</p>}
            </div>
            <div className="space-y-2 text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">The bus</p>
              {r.vehicle && <p className="text-fg">{r.vehicle.name ? `${r.vehicle.name}, ` : ""}<span className="font-mono">{r.vehicle.registration}</span></p>}
              {[["Driver", r.driver], ["Minder", r.minder]].map(([role, p]) => p && typeof p !== "string" && (
                <p key={role as string} className="text-fg-muted">{role as string}: <span className="text-fg">{p.name}</span>{" "}<a href={`tel:${p.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1 text-accent-strong hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{p.phone}</a></p>
              ))}
            </div>
          </CardContent></Card>
          <Journey child={child} />
          {child.recent.length > 0 && (
            <details className="text-sm"><summary className="cursor-pointer font-medium text-fg-muted">Recent journeys</summary>
              <ul className="mt-2 divide-y divide-line rounded-control border border-line">{child.recent.map((t, i) => (
                <li key={i} className="flex items-center justify-between gap-3 px-3 py-2"><span className="text-fg">{formatDay(t.date)} · {t.direction === "morning" ? "Morning" : "Afternoon"}</span><span className="text-fg-muted">{label(t.direction, t.status)}{t.at ? ` · ${time(t.at)}` : ""}</span></li>
              ))}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

export function Family() {
  const { data, isLoading, isError, error } = useFamily();
  if (isLoading) return <Skeleton className="h-56" />;
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (!data || data.length === 0) return <EmptyState icon={Bus} headingLevel={2} title="No children linked yet" />;
  return <div className="space-y-10">{data.map((c) => <ChildCard key={c.student.id} child={c} />)}</div>;
}
