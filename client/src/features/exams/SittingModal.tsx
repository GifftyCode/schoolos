import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { examApi, type Sitting } from "./api";
import { useExamMutation } from "./hooks";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:00");
const schema = z
  .object({
    assessmentId: z.string().optional(),
    date: z.string().min(1, "Choose a date"),
    startTime: time,
    endTime: time,
    roomId: z.string().optional(),
    invigilatorIds: z.array(z.string()),
    notes: z.string().max(500).optional(),
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "End must be after start" });
type Values = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  sitting: Sitting | null;
  termId: string;
  /** Sittings already scheduled, so each assessment is offered only once. */
  scheduledAssessmentIds: Set<string>;
}

export function SittingModal({ open, onClose, sitting, termId, scheduledAssessmentIds }: Props) {
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });

  const assessments = useQuery({
    queryKey: ["exams", "assessments", termId],
    queryFn: () => examApi.assessments({ termId }),
    enabled: open && !sitting && Boolean(termId),
  });
  const choices = (assessments.data?.items ?? []).filter((a) => ["exam", "test"].includes(a.type) && !scheduledAssessmentIds.has(a._id));

  useEffect(() => {
    if (!open) return;
    reset(
      sitting
        ? { date: sitting.date, startTime: sitting.startTime, endTime: sitting.endTime, roomId: sitting.room?._id ?? "", invigilatorIds: sitting.invigilators?.map((i) => i._id) ?? [], notes: sitting.notes }
        : { assessmentId: "", date: "", startTime: "09:00", endTime: "11:00", roomId: "", invigilatorIds: [], notes: "" }
    );
  }, [open, sitting, reset]);

  const date = useWatch({ control, name: "date" });
  const startTime = useWatch({ control, name: "startTime" });
  const endTime = useWatch({ control, name: "endTime" });
  const windowOk = Boolean(date && /^\d\d:\d\d$/.test(startTime ?? "") && /^\d\d:\d\d$/.test(endTime ?? "") && endTime! > startTime!);
  const free = useQuery({
    queryKey: ["exams", "free", date, startTime, endTime, sitting?._id],
    queryFn: () => examApi.free({ date, startTime, endTime, excludeId: sitting?._id }),
    enabled: open && windowOk,
  });

  const rooms = [...(free.data?.rooms ?? [])];
  if (sitting?.room && !rooms.some((r) => r._id === sitting.room!._id)) rooms.unshift(sitting.room);
  const staff = [...(free.data?.staff ?? [])];
  for (const i of sitting?.invigilators ?? []) if (!staff.some((s) => s._id === i._id)) staff.unshift(i);

  const save = useExamMutation((v: Values) => {
    const body = { date: v.date, startTime: v.startTime, endTime: v.endTime, roomId: v.roomId || null, invigilatorIds: v.invigilatorIds, notes: v.notes || undefined };
    return sitting ? examApi.update(sitting._id, body) : examApi.create({ ...body, assessmentId: v.assessmentId });
  });
  const remove = useExamMutation((id: string) => examApi.remove(id));

  const submit = handleSubmit(async (v) => {
    if (!sitting && !v.assessmentId) return;
    try { await save.mutateAsync(v); toast.success(sitting ? "Exam updated" : "Exam scheduled"); onClose(); } catch { /* shown inline */ }
  });
  const onDelete = async () => {
    if (!sitting || !window.confirm("Remove this exam from the timetable?")) return;
    try { await remove.mutateAsync(sitting._id); toast.success("Exam removed"); onClose(); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-xl"
      title={sitting ? `${sitting.subject.name} · ${sitting.class.name}` : "Schedule an exam"}
      description={sitting ? `${sitting.assessment.name}, currently ${formatDate(sitting.date, { weekday: "long", day: "numeric", month: "long" })}` : "Choose the exam, then the time, room and invigilators."}
      footer={
        <>
          {sitting && <Button variant="ghost" className="mr-auto text-danger" onClick={onDelete} loading={remove.isPending}><Trash2 className="h-4 w-4" aria-hidden="true" /> Remove</Button>}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>{sitting ? "Save changes" : "Schedule exam"}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        {!sitting && (
          <>
            <SelectField label="Exam" required hint={choices.length === 0 && !assessments.isLoading ? "Every exam and test in this term already has a sitting, or none have been created yet." : undefined} {...register("assessmentId")}>
              <option value="">{assessments.isLoading ? "Loading…" : "Select an exam…"}</option>
              {choices.map((a) => <option key={a._id} value={a._id}>{a.subject.name} · {a.class.name} — {a.name}</option>)}
            </SelectField>
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Date" type="date" required error={errors.date?.message} {...register("date")} />
          <TextField label="Starts" type="time" required error={errors.startTime?.message} {...register("startTime")} />
          <TextField label="Ends" type="time" required error={errors.endTime?.message} {...register("endTime")} />
        </div>

        <SelectField label="Room" hint={windowOk ? "Only rooms free in this window are listed." : "Set the date and time to see free rooms."} {...register("roomId")}>
          <option value="">No room assigned</option>
          {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
        </SelectField>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-fg">Invigilators</legend>
          <Controller control={control} name="invigilatorIds" render={({ field }) => (
            <div className="grid max-h-40 grid-cols-2 gap-x-4 gap-y-2.5 overflow-y-auto rounded-control border border-line p-3">
              {staff.length === 0 && <p className="col-span-full text-sm text-fg-muted">{windowOk ? "No staff are free in this window." : "Set the date and time first."}</p>}
              {staff.map((s) => (
                <Checkbox key={s._id} label={s.name ?? "Staff"} checked={field.value.includes(s._id)}
                  onCheckedChange={(on) => field.onChange(on === true ? [...field.value, s._id] : field.value.filter((x) => x !== s._id))} />
              ))}
            </div>
          )} />
        </fieldset>
        <Textarea label="Notes for candidates" rows={2} placeholder="e.g. Calculators allowed. Arrive 15 minutes early." {...register("notes")} />
      </form>
    </Modal>
  );
}
