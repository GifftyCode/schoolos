import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { timetableApi } from "@/api/timetableApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Room } from "@/types/timetable";
import { useRooms, useTimetableMutation } from "./hooks";

const TYPES = ["classroom", "laboratory", "hall", "library", "gym", "studio", "other"] as const;
const schema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  type: z.enum(TYPES),
  capacity: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), z.coerce.number().int().positive("Enter a whole number").optional()),
});
type Values = z.infer<typeof schema>;

function RoomModal({ room, open, onClose }: { room: Room | null; open: boolean; onClose: () => void }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });
  useEffect(() => {
    if (open) reset(room ? { name: room.name, type: room.type, capacity: room.capacity ?? undefined } : { name: "", type: "classroom", capacity: undefined });
  }, [open, room, reset]);
  const save = useTimetableMutation((v: Values) => {
    const body = { name: v.name, type: v.type, capacity: v.capacity ?? null };
    return room ? timetableApi.updateRoom(room._id, body) : timetableApi.createRoom(body);
  });
  const submit = handleSubmit(async (v) => {
    try { await save.mutateAsync(v); toast.success(room ? "Room updated" : "Room added"); onClose(); } catch { /* inline */ }
  });
  return (
    <Modal open={open} onClose={onClose} title={room ? "Edit room" : "Add a room"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <TextField label="Name" required placeholder="Science Lab 1" error={errors.name?.message} {...register("name")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Type" {...register("type")}>
            {TYPES.map((t) => <option key={t} value={t} className="capitalize">{t[0]!.toUpperCase() + t.slice(1)}</option>)}
          </SelectField>
          <TextField label="Capacity" type="number" inputMode="numeric" min={1} error={errors.capacity?.message as string | undefined} {...register("capacity")} />
        </div>
      </form>
    </Modal>
  );
}

export function RoomsPanel() {
  const { data: rooms = [], isLoading } = useRooms(true);
  const [editing, setEditing] = useState<Room | null>(null);
  const [open, setOpen] = useState(false);
  const toggle = useTimetableMutation((r: Room) => timetableApi.updateRoom(r._id, { status: r.status === "active" ? "archived" : "active" }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-fg-muted">Classrooms, labs and halls that lessons can be booked into. Archive a room instead of deleting it to keep past timetables intact.</p>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> Add room</Button>
      </div>
      <DataTable
        caption="Rooms"
        loading={isLoading}
        rows={rooms}
        emptyMessage="No rooms yet."
        columns={[
          { key: "name", header: "Room" },
          { key: "type", header: "Type", render: (r) => <span className="capitalize">{r.type}</span> },
          { key: "capacity", header: "Capacity", render: (r) => r.capacity ?? "—" },
          { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "active" ? "success" : "neutral"} dot className="capitalize">{r.status}</Badge> },
          { key: "actions", header: <span className="sr-only">Actions</span>, align: "right", render: (r) => (
            <span className="inline-flex gap-1">
              <Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => { setEditing(r); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label={`${r.status === "active" ? "Archive" : "Restore"} ${r.name}`} onClick={() => toggle.mutate(r)}>
                {r.status === "active" ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
              </Button>
            </span>
          ) },
        ]}
      />
      <RoomModal room={editing} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
