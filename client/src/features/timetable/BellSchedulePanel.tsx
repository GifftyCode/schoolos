import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
import type { Slot } from "@/types/timetable";
import { useSlots, useTimetableMutation } from "./hooks";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 08:30");
const schema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    kind: z.enum(["lesson", "break", "lunch", "assembly"]),
    startTime: time,
    endTime: time,
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "End must be after start" });
type Values = z.infer<typeof schema>;

const KIND_TONE = { lesson: "accent", break: "neutral", lunch: "neutral", assembly: "info" } as const;

function SlotModal({ slot, open, onClose }: { slot: Slot | null; open: boolean; onClose: () => void }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });
  useEffect(() => {
    if (open) reset(slot ? { name: slot.name, kind: slot.kind, startTime: slot.startTime, endTime: slot.endTime } : { name: "", kind: "lesson", startTime: "", endTime: "" });
  }, [open, slot, reset]);

  const save = useTimetableMutation((v: Values) => (slot ? timetableApi.updateSlot(slot._id, v) : timetableApi.createSlot(v)));
  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(v);
      toast.success(slot ? "Period updated" : "Period added");
      onClose();
    } catch { /* shown inline */ }
  });

  return (
    <Modal open={open} onClose={onClose} title={slot ? "Edit period" : "Add a period"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <TextField label="Name" required placeholder="Period 1" error={errors.name?.message} {...register("name")} />
        <SelectField label="Type" {...register("kind")}>
          <option value="lesson">Lesson</option><option value="break">Break</option>
          <option value="lunch">Lunch</option><option value="assembly">Assembly</option>
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starts" required type="time" error={errors.startTime?.message} {...register("startTime")} />
          <TextField label="Ends" required type="time" error={errors.endTime?.message} {...register("endTime")} />
        </div>
      </form>
    </Modal>
  );
}

export function BellSchedulePanel() {
  const { data: slots = [], isLoading } = useSlots();
  const [editing, setEditing] = useState<Slot | null>(null);
  const [open, setOpen] = useState(false);
  const remove = useTimetableMutation((id: string) => timetableApi.deleteSlot(id));

  const onDelete = async (s: Slot) => {
    if (!window.confirm(`Remove "${s.name}" from the bell schedule?`)) return;
    try { await remove.mutateAsync(s._id); toast.success("Period removed"); }
    catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-fg-muted">The school day's periods and breaks, shared by every class. Lessons can only be scheduled in lesson periods.</p>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> Add period</Button>
      </div>
      <DataTable
        caption="Bell schedule"
        loading={isLoading}
        rows={slots}
        emptyMessage="No periods yet. Add your first period to start building timetables."
        columns={[
          { key: "name", header: "Period" },
          { key: "time", header: "Time", render: (s) => <span className="tabular-nums">{s.startTime} – {s.endTime}</span> },
          { key: "kind", header: "Type", render: (s) => <Badge tone={KIND_TONE[s.kind]} className="capitalize">{s.kind}</Badge> },
          { key: "actions", header: <span className="sr-only">Actions</span>, align: "right", render: (s) => (
            <span className="inline-flex gap-1">
              <Button size="icon" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => { setEditing(s); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => onDelete(s)}><Trash2 className="h-4 w-4 text-danger" /></Button>
            </span>
          ) },
        ]}
      />
      <SlotModal slot={editing} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
