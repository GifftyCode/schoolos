import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { toast } from "@/components/ui/toast";
import { timetableApi } from "@/api/timetableApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { DAY_LABELS, type Lesson, type Slot } from "@/types/timetable";
import { useFree, useTimetableMutation, type ClassOption } from "./hooks";

const schema = z.object({
  subjectId: z.string().min(1, "Select a subject"),
  dayOfWeek: z.coerce.number().int().min(1).max(5),
  slotId: z.string().min(1, "Select a period"),
  roomId: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export type LessonTarget =
  | { type: "create"; dayOfWeek: number; slotId: string }
  | { type: "edit"; lesson: Lesson };

interface LessonModalProps {
  target: LessonTarget | null;
  onClose: () => void;
  termId: string;
  klass: ClassOption;
  slots: Slot[];
}

export function LessonModal({ target, onClose, termId, klass, slots }: LessonModalProps) {
  const editing = target?.type === "edit" ? target.lesson : null;
  const lessonSlots = slots.filter((s) => s.kind === "lesson");
  const schedulable = klass.subjects.filter((s) => s.teacher);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as never });
  const { register, handleSubmit, reset, control, formState: { errors } } = form;

  useEffect(() => {
    if (!target) return;
    reset(
      target.type === "edit"
        ? { subjectId: target.lesson.subject._id, dayOfWeek: target.lesson.dayOfWeek, slotId: target.lesson.slot._id, roomId: target.lesson.room?._id ?? "" }
        : { subjectId: "", dayOfWeek: target.dayOfWeek, slotId: target.slotId, roomId: "" }
    );
  }, [target, reset]);

  const day = useWatch({ control, name: "dayOfWeek" });
  const slotId = useWatch({ control, name: "slotId" });
  const subjectId = useWatch({ control, name: "subjectId" });
  const { data: free } = useFree(target && slotId ? { termId, dayOfWeek: Number(day), slotId } : null);

  // Rooms free at that time, plus this lesson's own current room (it occupies itself).
  const rooms = [...(free?.rooms ?? [])];
  if (editing?.room && !rooms.some((r) => r._id === editing.room!._id)) {
    rooms.unshift({ _id: editing.room._id, name: editing.room.name, type: "classroom", status: "active" });
  }
  const teacher = schedulable.find((s) => s.subject._id === subjectId)?.teacher;
  const teacherName = teacher?.user ? `${teacher.user.firstName} ${teacher.user.lastName}` : editing?.teacher?.name;

  const save = useTimetableMutation(async (v: FormValues) =>
    editing
      ? timetableApi.updateEntry(editing.entryId, { dayOfWeek: Number(v.dayOfWeek), slotId: v.slotId, roomId: v.roomId || null })
      : timetableApi.createEntry({ classId: klass._id, termId, subjectId: v.subjectId, slotId: v.slotId, dayOfWeek: Number(v.dayOfWeek), roomId: v.roomId || null })
  );
  const remove = useTimetableMutation((id: string) => timetableApi.deleteEntry(id));

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(v);
      toast.success(editing ? "Lesson updated" : "Lesson scheduled");
      onClose();
    } catch {
      /* the error is shown inline below */
    }
  });

  const onDelete = async () => {
    if (!editing) return;
    try {
      await remove.mutateAsync(editing.entryId);
      toast.success("Lesson removed");
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={editing ? `${editing.subject.name} · ${klass.name}` : `Schedule a lesson · ${klass.name}`}
      description={editing ? "Move it to another period or change its room." : "Pick the subject, then confirm the time and room."}
      footer={
        <>
          {editing && (
            <Button variant="ghost" className="mr-auto text-danger" onClick={onDelete} loading={remove.isPending}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={onSubmit} loading={save.isPending}>{editing ? "Save changes" : "Schedule lesson"}</Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}

        {!editing && schedulable.length === 0 && (
          <Alert type="warning">
            {klass.name} has no subjects with a teacher yet. Assign them under Academics → Classes first.
          </Alert>
        )}
        <SelectField label="Subject" required disabled={Boolean(editing)} error={errors.subjectId?.message} {...register("subjectId")}>
          <option value="">Select a subject…</option>
          {(editing ? klass.subjects : schedulable).map((s) => (
            <option key={s.subject._id} value={s.subject._id}>{s.subject.name}</option>
          ))}
        </SelectField>
        {teacherName && <p className="-mt-2 text-sm text-fg-muted">Taught by <span className="font-medium text-fg">{teacherName}</span></p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Day" required error={errors.dayOfWeek?.message} {...register("dayOfWeek")}>
            {DAY_LABELS.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
          </SelectField>
          <SelectField label="Period" required error={errors.slotId?.message} {...register("slotId")}>
            {lessonSlots.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
          </SelectField>
        </div>

        <SelectField label="Room" hint="Only rooms that are free at this time are listed." {...register("roomId")}>
          <option value="">No room assigned</option>
          {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
        </SelectField>
      </form>
    </Modal>
  );
}
