import { useEffect, useState } from "react";
import { ArrowLeft, Megaphone, Pencil, Plus, Printer, Sunrise, Sunset, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { transportApi } from "@/api/transportApi";
import { downloadFile } from "@/lib/download";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { RouteItem, StudentHit } from "@/types/transport";
import { useCrew, useRoute, useRoutes, useTransportMutation, useVehicles } from "./hooks";

interface StopRow { id?: string; name: string; pickupTime: string; dropoffTime: string }

function RouteForm({ route, onClose }: { route: RouteItem | null; onClose: () => void }) {
  const vehicles = useVehicles();
  const crew = useCrew();
  const [f, setF] = useState({ name: "", description: "", vehicle: "", driver: "", minder: "", fee: "", active: true });
  const [stops, setStops] = useState<StopRow[]>([{ name: "", pickupTime: "", dropoffTime: "" }]);
  const [err, setErr] = useState<string>();
  const save = useTransportMutation((b: Record<string, unknown>) => transportApi.saveRoute(route?.id ?? null, b));
  useEffect(() => {
    if (!route) return;
    setF({ name: route.name, description: route.description, vehicle: route.vehicle?.id ?? "", driver: route.driver?.id ?? "", minder: route.minder?.id ?? "", fee: route.fee ? String(route.fee) : "", active: route.active });
    setStops(route.stops.map((s) => ({ id: s.id, name: s.name, pickupTime: s.pickupTime, dropoffTime: s.dropoffTime })));
  }, [route]);
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= stops.length) return; const next = [...stops]; [next[i], next[j]] = [next[j]!, next[i]!]; setStops(next); };
  const submit = async () => {
    setErr(undefined);
    if (!f.name.trim()) return setErr("Name the route.");
    if (stops.some((s) => !s.name.trim())) return setErr("Every stop needs a name. Remove the empty ones.");
    try {
      await save.mutateAsync({ name: f.name.trim(), description: f.description, vehicle: f.vehicle || null, driver: f.driver || null, minder: f.minder || null, fee: Number(f.fee || 0), active: f.active, stops: stops.map((s) => ({ ...(s.id ? { id: s.id } : {}), name: s.name.trim(), pickupTime: s.pickupTime, dropoffTime: s.dropoffTime })) });
      toast.success("Route saved");
      onClose();
    } catch (e) { setErr(getErrorMessage(e)); }
  };
  const setStop = (i: number, patch: Partial<StopRow>) => setStops(stops.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Modal open onClose={onClose} title={route ? `Edit ${route.name}` : "Add a route"} maxWidth="max-w-3xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save route</Button></>}>
      <div className="space-y-5">
        {err && <Alert type="error">{err}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Route name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Lekki" />
          <TextField label="Fee per term" type="number" min="0" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} hint="For information. Finance bills it." />
          <SelectField label="Vehicle" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}><option value="">Not assigned</option>{vehicles.data?.filter((v) => v.status !== "retired").map((v) => <option key={v.id} value={v.id}>{v.registration}{v.name ? ` (${v.name})` : ""} · {v.capacity} seats</option>)}</SelectField>
          <SelectField label="Driver" value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })}><option value="">Not assigned</option>{crew.data?.filter((p) => p.kind === "driver" && p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</SelectField>
          <SelectField label="Minder" value={f.minder} onChange={(e) => setF({ ...f, minder: e.target.value })}><option value="">Not assigned</option>{crew.data?.filter((p) => p.kind === "minder" && p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</SelectField>
          <label className="flex items-center gap-2 pt-7 text-sm text-fg"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} className="h-4 w-4" /> Route is running</label>
        </div>
        <fieldset className="space-y-3">
          <legend className="font-display text-base font-medium text-fg">Stops, in the order the bus visits them in the morning</legend>
          <ul className="space-y-2" aria-label="Stops">
            {stops.map((s, i) => (
              <li key={s.id ?? `new-${i}`} className="grid grid-cols-[1fr_6.5rem_6.5rem_auto] items-end gap-2">
                <TextField label={`Stop ${i + 1} name`} value={s.name} onChange={(e) => setStop(i, { name: e.target.value })} />
                <TextField label={`Stop ${i + 1} pick-up`} type="time" value={s.pickupTime} onChange={(e) => setStop(i, { pickupTime: e.target.value })} />
                <TextField label={`Stop ${i + 1} drop-off`} type="time" value={s.dropoffTime} onChange={(e) => setStop(i, { dropoffTime: e.target.value })} />
                <span className="flex gap-1 pb-1">
                  <Button variant="ghost" size="icon" aria-label={`Move stop ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                  <Button variant="ghost" size="icon" aria-label={`Move stop ${i + 1} down`} disabled={i === stops.length - 1} onClick={() => move(i, 1)}>↓</Button>
                  <Button variant="ghost" size="icon" aria-label={`Remove stop ${i + 1}`} onClick={() => setStops(stops.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                </span>
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" onClick={() => setStops([...stops, { name: "", pickupTime: "", dropoffTime: "" }])}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a stop</Button>
        </fieldset>
      </div>
    </Modal>
  );
}

function AddChild({ route, onClose }: { route: RouteItem; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [who, setWho] = useState<StudentHit | null>(null);
  const [stop, setStop] = useState(route.stops[0]?.id ?? "");
  const [direction, setDirection] = useState("both");
  const [err, setErr] = useState<string>();
  const assign = useTransportMutation(() => transportApi.assign({ studentId: who!.id, routeId: route.id, stopId: stop, direction }));
  const search = async (v: string) => { setQ(v); setWho(null); setHits(v.trim().length >= 2 ? await transportApi.findStudents(v.trim()).catch(() => []) : []); };
  const submit = async () => {
    setErr(undefined);
    if (!who) return setErr("Choose a child.");
    if (!stop) return setErr("Choose a stop.");
    try { await assign.mutateAsync(undefined); toast.success(`${who.name} has a seat`); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`Give a child a seat on ${route.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={assign.isPending}>Give seat</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Find a child" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name or student ID" hint="Only children without a seat are listed." />
        {who ? <p className="rounded-control bg-sunken px-3 py-2 text-sm" role="status"><strong>{who.name}</strong> · {who.studentId}{who.className ? ` · ${who.className}` : ""}</p> : hits.length > 0 && (
          <ul className="divide-y divide-line rounded-control border border-line" aria-label="Matching children">{hits.map((h) => <li key={h.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-sunken" onClick={() => setWho(h)}>{h.name} <span className="text-xs text-fg-subtle">{h.studentId}{h.className ? ` · ${h.className}` : ""}</span></button></li>)}</ul>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Stop" value={stop} onChange={(e) => setStop(e.target.value)}>{route.stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>
          <SelectField label="Journeys" value={direction} onChange={(e) => setDirection(e.target.value)}><option value="both">Morning and afternoon</option><option value="morning">Morning only</option><option value="afternoon">Afternoon only</option></SelectField>
        </div>
      </div>
    </Modal>
  );
}

function RouteDetail({ id, onBack, onTrip }: { id: string; onBack: () => void; onTrip: (tripId: string) => void }) {
  const { data, isLoading, isError, error } = useRoute(id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const start = useTransportMutation((direction: string) => transportApi.startTrip(id, direction));
  const end = useTransportMutation((seat: string) => transportApi.endSeat(seat));
  const send = useTransportMutation((m: string) => transportApi.notice(id, m));
  const [noticeErr, setNoticeErr] = useState<string>();

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const { route, roster } = data;
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); } };
  const run = async (direction: string) => { try { const r = await start.mutateAsync(direction); onTrip(r.trip.id); } catch (e) { toast.error(getErrorMessage(e)); } };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All routes</button>
          <h2 className="font-display text-2xl font-medium text-fg">{route.name}</h2>
          <p className="text-sm text-fg-muted">{route.vehicle ? `${route.vehicle.name ? `${route.vehicle.name}, ` : ""}${route.vehicle.registration}` : "No vehicle"} · {route.driver ? `Driver ${route.driver.name}` : "No driver"}{route.minder ? ` · Minder ${route.minder.name}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => run("morning")} loading={start.isPending}><Sunrise className="h-4 w-4" aria-hidden="true" /> Morning trip</Button>
          <Button onClick={() => run("afternoon")} loading={start.isPending}><Sunset className="h-4 w-4" aria-hidden="true" /> Afternoon trip</Button>
          <Button variant="secondary" onClick={() => act(() => downloadFile(`/transport/routes/${id}/manifest.pdf`, undefined, "Pick-up-list.pdf"), "Downloaded")}><Printer className="h-4 w-4" aria-hidden="true" /> Pick-up list</Button>
          <Button variant="secondary" onClick={() => { setNoticeErr(undefined); setNotice(""); }}><Megaphone className="h-4 w-4" aria-hidden="true" /> Tell families</Button>
          <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-fg-muted" role="status">{route.seats} child{route.seats === 1 ? "" : "ren"}{route.capacity ? ` of ${route.capacity} seats` : ""}{route.fee > 0 ? ` · ${formatCurrency(route.fee)} per term` : ""}</p>
        <Button size="sm" onClick={() => setAdding(true)} disabled={route.stops.length === 0}><Plus className="h-4 w-4" aria-hidden="true" /> Give a child a seat</Button>
      </div>

      {route.stops.length === 0 ? <Alert type="info">This route has no stops yet. Edit it to add them.</Alert> : (
        <ol className="space-y-3" aria-label="Stops">
          {route.stops.map((s, i) => {
            const kids = roster.filter((r) => r.stopId === s.id);
            return (
              <li key={s.id}><Card className="p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <h3 className="font-medium text-fg">{i + 1}. {s.name}</h3>
                  <span className="text-xs text-fg-subtle">{s.pickupTime && `Pick-up ${s.pickupTime}`}{s.pickupTime && s.dropoffTime && " · "}{s.dropoffTime && `Drop-off ${s.dropoffTime}`}</span>
                </div>
                {kids.length === 0 ? <p className="px-4 py-3 text-sm text-fg-muted">Nobody at this stop.</p> : (
                  <ul className="divide-y divide-line">{kids.map((k) => (
                    <li key={k.assignmentId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <span className="text-fg">{k.student.name} <span className="text-xs text-fg-subtle">{k.student.className}</span>{k.direction !== "both" && <Badge tone="neutral" className="ml-2">{k.direction === "morning" ? "Mornings" : "Afternoons"}</Badge>}</span>
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (window.confirm(`End ${k.student.name}'s seat on ${route.name}?`)) void act(() => end.mutateAsync(k.assignmentId), "Seat ended"); }} aria-label={`End ${k.student.name}'s seat`}>End seat</Button>
                    </li>
                  ))}</ul>
                )}
              </Card></li>
            );
          })}
        </ol>
      )}

      {editing && <RouteForm route={route} onClose={() => setEditing(false)} />}
      {adding && <AddChild route={route} onClose={() => setAdding(false)} />}
      <Modal open={notice !== null} onClose={() => setNotice(null)} title={`Tell the ${route.name} families`} description="Everyone with a child on this route gets a notification."
        footer={<><Button variant="secondary" onClick={() => setNotice(null)}>Cancel</Button><Button loading={send.isPending} onClick={async () => { setNoticeErr(undefined); try { const r = await send.mutateAsync(notice ?? ""); toast.success(`Sent to ${r.notified} people`); setNotice(null); } catch (e) { setNoticeErr(getErrorMessage(e)); } }}>Send</Button></>}>
        <div className="space-y-3">{noticeErr && <Alert type="error">{noticeErr}</Alert>}<Textarea label="Message" rows={4} maxLength={300} value={notice ?? ""} onChange={(e) => setNotice(e.target.value)} placeholder="The bus is running 20 minutes late because of traffic." /></div>
      </Modal>
    </div>
  );
}

export function RoutesTab({ selected, onSelect, onTrip }: { selected: string | null; onSelect: (id: string | null) => void; onTrip: (id: string) => void }) {
  const { data, isLoading, isError, error } = useRoutes();
  const [adding, setAdding] = useState(false);
  if (selected) return <RouteDetail id={selected} onBack={() => onSelect(null)} onTrip={onTrip} />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add a route</Button></div>
      {isLoading ? <Skeleton className="h-40" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Routes">
          {data.map((r) => (
            <li key={r.id}><button type="button" onClick={() => onSelect(r.id)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-sunken">
              <span><span className="block font-medium text-fg">{r.name}</span><span className="block text-xs text-fg-subtle">{r.stops.length} stop{r.stops.length === 1 ? "" : "s"} · {r.vehicle?.registration ?? "no vehicle"} · {r.driver?.name ?? "no driver"}</span></span>
              <span className="flex items-center gap-3"><span className="text-sm text-fg-muted">{r.seats}{r.capacity ? ` / ${r.capacity}` : ""} seats</span>{!r.active && <Badge tone="neutral">Not running</Badge>}</span>
            </button></li>
          ))}
        </ul></Card>
      ) : <EmptyState headingLevel={2} title="No routes yet" description="Add a route, its stops and its bus, then give children seats." />}
      {adding && <RouteForm route={null} onClose={() => setAdding(false)} />}
    </div>
  );
}
