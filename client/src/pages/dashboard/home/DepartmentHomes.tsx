import { Link } from "react-router-dom";
import { AlertTriangle, Bus, CalendarClock, DoorOpen, HeartPulse, Library, Package, Pill, Route, UserCheck, Users, Wrench } from "lucide-react";
import { StatTile } from "@/components/charts/StatTile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatCurrency, formatNumber } from "@/lib/format";
import { formatDateTime } from "@/lib/format";
import type { ClinicDashboard, GateDashboard, LibraryDashboard, StoresDashboard, TransportDashboard } from "@/types/dashboard";
import { Panel } from "./shared";

const OK = <p className="flex items-center gap-2 py-2 text-sm text-fg-muted"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" /> Nothing needs attention.</p>;

export function LibraryHome({ data }: { data: LibraryDashboard }) {
  const l = data.library;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Books out" value={formatNumber(l.onLoan)} icon={Library} to="/dashboard/library" hint={`${formatNumber(l.titles)} titles · ${formatNumber(l.copies)} copies`} />
        <StatTile label="Overdue" value={formatNumber(l.overdue)} icon={AlertTriangle} to="/dashboard/library" tone={l.overdue ? "danger" : "default"} hint={l.overdue ? "Chase these first" : "All returned on time"} />
        <StatTile label="Due today" value={formatNumber(l.dueToday)} icon={CalendarClock} hint="Expect these back" />
        <StatTile label="Unpaid fines" value={formatCurrency(l.unpaidFines)} icon={Package} tone={l.unpaidFines ? "warning" : "default"} hint={l.readyForPickup ? `${l.readyForPickup} reserved book${l.readyForPickup === 1 ? "" : "s"} ready for pickup` : `${l.reservations} reservation${l.reservations === 1 ? "" : "s"}`} />
      </div>
      <Panel title="At the desk" description="Issue, return and look up books by scanning the barcode.">
        <Button asChild><Link to="/dashboard/library">Open the library desk</Link></Button>
      </Panel>
    </div>
  );
}

export function ClinicHome({ data }: { data: ClinicDashboard }) {
  const c = data.clinic;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Visits today" value={formatNumber(c.visitsToday)} icon={HeartPulse} to="/dashboard/clinic" hint={`${formatNumber(c.visitsThisWeek)} in the last 7 days`} />
        <StatTile label="Sent home today" value={formatNumber(c.sentHomeToday)} icon={Users} hint={c.sentHomeToday ? "Families were told" : "None today"} />
        <StatTile label="Medicine alerts" value={formatNumber(c.stockAlerts)} icon={Pill} to="/dashboard/clinic" tone={c.stockAlerts ? "warning" : "default"} hint={c.stockAlerts ? "Low or expiring" : "Stock is fine"} />
      </div>
      <Panel title="Medicine to look at" description="Running low or close to its expiry date.">
        {c.alerts.length === 0 ? OK : (
          <ul className="divide-y divide-line">
            {c.alerts.map((a, i) => (
              <li key={`${a.id}-${i}`} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="font-medium text-fg">{a.name}</span>
                {a.kind === "low"
                  ? <Badge tone="warning">Low: {a.quantity} {a.unit} left</Badge>
                  : <Badge tone={(a.daysLeft ?? 0) <= 7 ? "danger" : "warning"}>{(a.daysLeft ?? 0) < 0 ? "Expired" : `Expires in ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"}`}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function StoresHome({ data }: { data: StoresDashboard }) {
  const s = data.stores;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Items in stock" value={formatNumber(s.items)} icon={Package} to="/dashboard/inventory" hint={`Worth ${formatCurrency(s.stockValue, "NGN", { compact: true })}`} />
        <StatTile label="Running low" value={formatNumber(s.lowStock)} icon={AlertTriangle} to="/dashboard/inventory" tone={s.lowStock ? "warning" : "default"} hint={s.lowStock ? "Reorder soon" : "Everything above its level"} />
        <StatTile label="Requests waiting" value={formatNumber(s.pendingRequests)} icon={Users} to="/dashboard/inventory?tab=requests" tone={s.pendingRequests ? "warning" : "default"} hint={s.pendingRequests ? "Staff are waiting for supplies" : "No one is waiting"} />
        <StatTile label="Warranties ending" value={formatNumber(s.warrantyExpiring)} icon={Wrench} hint="In the next 60 days" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Reorder soon" description="At or below the reorder level.">
          {s.low.length === 0 ? OK : (
            <ul className="divide-y divide-line">{s.low.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="font-medium text-fg">{i.name}</span><span className="tabular-nums text-fg-muted">{i.quantity} {i.unit} left (reorder at {i.reorderLevel})</span></li>
            ))}</ul>
          )}
        </Panel>
        <Panel title="Warranties ending" description="Assets whose cover is about to run out.">
          {s.warranties.length === 0 ? OK : (
            <ul className="divide-y divide-line">{s.warranties.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><span className="font-medium text-fg">{w.name}</span> <span className="text-fg-subtle">{w.tag}</span></span><Badge tone={w.daysLeft <= 7 ? "danger" : "warning"}>{w.daysLeft < 0 ? "Expired" : `${w.daysLeft} day${w.daysLeft === 1 ? "" : "s"}`}</Badge></li>
            ))}</ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

const DIRECTION: Record<string, string> = { morning: "Morning run", afternoon: "Afternoon run" };
const TRIP_TONE: Record<string, "neutral" | "info" | "success"> = { in_progress: "info", completed: "success" };

export function TransportHome({ data }: { data: TransportDashboard }) {
  const t = data.transport;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Buses on the road" value={formatNumber(t.vehicles)} icon={Bus} to="/dashboard/transport" hint={`${formatNumber(t.routes)} route${t.routes === 1 ? "" : "s"}`} />
        <StatTile label="Children riding" value={formatNumber(t.seats)} icon={Users} hint="Seats in use" />
        <StatTile label="Routes needing a driver or bus" value={formatNumber(t.needsAttention)} icon={Route} to="/dashboard/transport" tone={t.needsAttention ? "danger" : "default"} hint={t.needsAttention ? "Fix before the next run" : "All routes covered"} />
        <StatTile label="Papers expiring" value={formatNumber(t.expiring)} icon={AlertTriangle} to="/dashboard/transport" tone={t.expiring ? "warning" : "default"} hint="Insurance, roadworthiness, licences (30 days)" />
      </div>
      <Panel title="Today's trips" description="Where each run has got to.">
        {t.today.length === 0 ? <p className="py-2 text-sm text-fg-muted">No trips have been started today.</p> : (
          <ul className="divide-y divide-line">
            {t.today.map((trip) => (
              <li key={trip.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span><span className="font-medium text-fg">{trip.route}</span> <span className="text-fg-subtle">{DIRECTION[trip.direction] ?? trip.direction}</span></span>
                <span className="flex items-center gap-3"><span className="tabular-nums text-fg-muted">{trip.boarded} of {trip.total} on board</span><Badge tone={TRIP_TONE[trip.status] ?? "neutral"}>{trip.status.replace("_", " ")}</Badge></span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function GateHome({ data }: { data: GateDashboard }) {
  const g = data.gate;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="On site now" value={formatNumber(g.onSite)} icon={DoorOpen} to="/dashboard/visitors" hint={`${formatNumber(g.leftToday)} left today`} />
        <StatTile label="Expected today" value={formatNumber(g.expected)} icon={CalendarClock} to="/dashboard/visitors" hint="Told to the gate by staff" />
        <StatTile label="Collections not on the list" value={formatNumber(g.unlisted)} icon={AlertTriangle} to="/dashboard/visitors" tone={g.unlisted ? "danger" : "default"} hint={g.unlisted ? "Today: check these were confirmed" : "None today"} />
        <StatTile label="Still signed in from earlier" value={formatNumber(g.stale)} icon={UserCheck} to="/dashboard/visitors" tone={g.stale ? "warning" : "default"} hint={g.stale ? "Probably left without signing out" : "All accounted for"} />
      </div>
      <Panel title="Expected next" description="Visitors staff have told the gate to look out for.">
        {g.next.length === 0 ? <p className="py-2 text-sm text-fg-muted">Nobody else is expected today.</p> : (
          <ul className="divide-y divide-line">
            {g.next.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><span className="font-medium text-fg">{v.name}</span>{v.organisation ? <span className="text-fg-subtle"> · {v.organisation}</span> : null}</span><span className="tabular-nums text-fg-muted">{formatDateTime(v.expectedAt)}</span></li>
            ))}
          </ul>
        )}
        <Button asChild className="mt-4"><Link to="/dashboard/visitors">Open the gate desk</Link></Button>
      </Panel>
    </div>
  );
}
