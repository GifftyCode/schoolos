import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { FormModal } from "@/components/FormModal";
import { toast } from "@/components/ui/toast";
import { boardingApi } from "@/api/boardingApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { House, RoomView, StudentRef } from "@/types/boarding";
import { ExeatForm } from "./ExeatForm";
import { useBoardingMutation, useHouse, useHouses } from "./hooks";

function HouseForm({ house, onClose }: { house: House | null; onClose: () => void }) {
  const save = useBoardingMutation((b: Record<string, unknown>) => boardingApi.saveHouse(house?.id ?? null, b));
  return (
    <FormModal title={house ? `Edit ${house.name}` : "Add a boarding house"} success="Saved" onClose={onClose}
      fields={[{ name: "name", label: "Name", required: true, placeholder: "Queen's House" }, { name: "gender", label: "Who lives here", type: "select", options: [{ value: "mixed", label: "Boys and girls" }, { value: "boys", label: "Boys" }, { value: "girls", label: "Girls" }] }, { name: "phone", label: "House phone", type: "tel" }, { name: "notes", label: "Notes" }]}
      initial={house ? { name: house.name, gender: house.gender, phone: house.phone, notes: house.notes } : { gender: "mixed" }}
      onSubmit={(v) => save.mutateAsync({ name: v.name.trim(), gender: v.gender, phone: v.phone, notes: v.notes, ...(house ? {} : { houseParents: [] }) })} />
  );
}

function AllocateModal({ room, onClose }: { room: RoomView; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(StudentRef & { boardingStatus: string })[]>([]);
  const [who, setWho] = useState<StudentRef | null>(null);
  const [err, setErr] = useState<string>();
  const assign = useBoardingMutation(() => boardingApi.allocate({ studentId: who!.id, roomId: room.id }));
  const search = async (v: string) => { setQ(v); setWho(null); setHits(v.trim().length >= 2 ? await boardingApi.findStudents(v.trim()).catch(() => []) : []); };
  const submit = async () => { setErr(undefined); if (!who) return setErr("Choose a student."); try { await assign.mutateAsync(undefined); toast.success(`${who.name} has a bed`); onClose(); } catch (e) { setErr(getErrorMessage(e)); } };
  return (
    <Modal open onClose={onClose} title={`Give a bed in ${room.name}`} description="The lowest free bed is chosen." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={assign.isPending}>Give bed</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <TextField label="Find a student" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name or student ID" hint="Only students without a bed are listed." />
        {who ? <p className="rounded-control bg-sunken px-3 py-2 text-sm" role="status"><strong>{who.name}</strong> · {who.studentId}</p> : hits.length > 0 && <ul className="divide-y divide-line rounded-control border border-line" aria-label="Matching students">{hits.map((h) => <li key={h.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-sunken" onClick={() => setWho(h)}>{h.name} <span className="text-xs text-fg-subtle">{h.studentId}{h.className ? ` · ${h.className}` : ""} · {h.gender}</span></button></li>)}</ul>}
      </div>
    </Modal>
  );
}

function MoveModal({ allocationId, name, rooms, onClose }: { allocationId: string; name: string; rooms: RoomView[]; onClose: () => void }) {
  const [room, setRoom] = useState("");
  const [err, setErr] = useState<string>();
  const move = useBoardingMutation(() => boardingApi.moveBed(allocationId, { roomId: room }));
  const submit = async () => { setErr(undefined); if (!room) return setErr("Choose a room."); try { await move.mutateAsync(undefined); toast.success("Moved"); onClose(); } catch (e) { setErr(getErrorMessage(e)); } };
  return (
    <Modal open onClose={onClose} title={`Move ${name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={move.isPending}>Move</Button></>}>
      <div className="space-y-4">{err && <Alert type="error">{err}</Alert>}<SelectField label="New room" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">Choose…</option>{rooms.filter((r) => r.status === "active").map((r) => <option key={r.id} value={r.id}>{r.name} ({r.beds - r.occupants.length} free)</option>)}</SelectField></div>
    </Modal>
  );
}

function HouseDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, isLoading, isError, error } = useHouse(id);
  const [allocating, setAllocating] = useState<RoomView | null>(null);
  const [moving, setMoving] = useState<{ id: string; name: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [addingRooms, setAddingRooms] = useState(false);
  const [exeatFor, setExeatFor] = useState<{ id: string; name: string } | null>(null);
  const end = useBoardingMutation((aid: string) => boardingApi.endBed(aid));
  const rooms = useBoardingMutation((v: { prefix: string; count: number; beds: number }) => boardingApi.addRooms(id, Array.from({ length: v.count }, (_, i) => ({ name: `${v.prefix} ${i + 1}`.trim(), beds: v.beds }))));
  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const { house, rooms: roomList } = data;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All houses</button><h2 className="font-display text-2xl font-medium text-fg">{house.name}</h2><p className="text-sm text-fg-muted" role="status">{house.occupied} of {house.beds} beds in use · {house.free} free</p></div>
        <div className="flex gap-2"><Button variant="secondary" onClick={() => setAddingRooms(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add rooms</Button><Button variant="secondary" onClick={() => setEditing(true)}>Edit house</Button></div>
      </div>
      {roomList.length === 0 ? <EmptyState headingLevel={2} title="No rooms yet" description="Add the rooms, then give students beds." /> : (
        <ul className="grid gap-4 lg:grid-cols-2" aria-label="Rooms">
          {roomList.map((r) => (
            <li key={r.id}><Card className="p-0">
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3"><h3 className="font-medium text-fg">{r.name} <span className="text-xs font-normal text-fg-subtle">{r.occupants.length}/{r.beds} beds</span></h3>{r.status === "maintenance" ? <Badge tone="warning">Closed</Badge> : r.occupants.length < r.beds && <Button size="sm" variant="secondary" onClick={() => setAllocating(r)} aria-label={`Give a bed in ${r.name}`}>Give a bed</Button>}</div>
              {r.occupants.length === 0 ? <p className="px-4 py-3 text-sm text-fg-muted">Empty.</p> : <ul className="divide-y divide-line">{r.occupants.map((o) => (
                <li key={o.allocationId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="text-fg"><span className="mr-2 font-mono text-xs text-fg-subtle">Bed {o.bed}</span>{o.student.name}{o.away && <Badge tone="info" className="ml-2">Away</Badge>}</span>
                  <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setExeatFor({ id: o.student.id, name: o.student.name })} aria-label={`Arrange an exeat for ${o.student.name}`}>Exeat</Button><Button size="sm" variant="ghost" onClick={() => setMoving({ id: o.allocationId, name: o.student.name })} aria-label={`Move ${o.student.name}`}>Move</Button><Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (window.confirm(`Take ${o.student.name} out of boarding? They become a day student.`)) void end.mutateAsync(o.allocationId).then(() => toast.success("Bed given up")).catch((e) => toast.error(getErrorMessage(e))); }} aria-label={`Give up ${o.student.name}'s bed`}>Give up</Button></span>
                </li>
              ))}</ul>}
            </Card></li>
          ))}
        </ul>
      )}
      {allocating && <AllocateModal room={allocating} onClose={() => setAllocating(null)} />}
      {moving && <MoveModal allocationId={moving.id} name={moving.name} rooms={roomList} onClose={() => setMoving(null)} />}
      {editing && <HouseForm house={house} onClose={() => setEditing(false)} />}
      {exeatFor && <ExeatForm student={exeatFor} onBehalf onClose={() => setExeatFor(null)} />}
      {addingRooms && <FormModal title="Add rooms" description="Rooms are named with the prefix and a number, e.g. Room 1, Room 2." success="Rooms added" onClose={() => setAddingRooms(false)}
        fields={[{ name: "prefix", label: "Name prefix", required: true, placeholder: "Room" }, { name: "count", label: "How many rooms", type: "number", required: true, min: 1 }, { name: "beds", label: "Beds in each", type: "number", required: true, min: 1 }]} initial={{ prefix: "Room", beds: "4" }}
        onSubmit={(v) => rooms.mutateAsync({ prefix: v.prefix.trim(), count: Number(v.count), beds: Number(v.beds) })} />}
    </div>
  );
}

export function HousesTab({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const { data, isLoading, isError, error } = useHouses();
  const [adding, setAdding] = useState(false);
  if (selected) return <HouseDetail id={selected} onBack={() => onSelect(null)} />;
  return (
    <div className="space-y-4">
      {data?.manager && <div className="flex justify-end"><Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add a house</Button></div>}
      {isLoading ? <Skeleton className="h-40" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.houses.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Houses">{data.houses.map((h) => (
          <li key={h.id}><button type="button" onClick={() => onSelect(h.id)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-sunken"><span><span className="block font-medium text-fg">{h.name}</span><span className="block text-xs text-fg-subtle">{h.rooms} rooms · {h.houseParents.map((p) => p.name).join(", ") || "no house parent yet"}</span></span><span className="text-sm text-fg-muted">{h.occupied}/{h.beds} beds</span></button></li>
        ))}</ul></Card>
      ) : <EmptyState headingLevel={2} title="No houses yet" description={data?.manager ? "Add your first boarding house." : "You aren't a house parent of any house."} />}
      {adding && <HouseForm house={null} onClose={() => setAdding(false)} />}
    </div>
  );
}
