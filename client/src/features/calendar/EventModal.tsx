import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { calendarApi } from "@/api/calendarApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLE_LABELS, type Role } from "@/utils/roles";
import { EVENT_TYPES, type CalendarEvent, type EventInput } from "@/types/calendar";
import { useClasses } from "@/features/timetable/hooks";
import { TYPE_META } from "./meta";
import { useCalendarMutation } from "./hooks";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:30");
const schema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(140),
    type: z.enum(EVENT_TYPES),
    allDay: z.boolean(),
    startDate: z.string().min(1, "Choose a date"),
    endDate: z.string().optional(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    location: z.string().trim().max(140).optional(),
    description: z.string().trim().max(2000).optional(),
    audienceRoles: z.array(z.string()),
    classes: z.array(z.string()),
  })
  .superRefine((v, ctx) => {
    const end = v.endDate || v.startDate;
    if (end < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "The end date can't be before the start" });
    if (!v.allDay) {
      if (!v.startTime || !time.safeParse(v.startTime).success) ctx.addIssue({ code: "custom", path: ["startTime"], message: "Enter a start time" });
      if (v.endTime && !time.safeParse(v.endTime).success) ctx.addIssue({ code: "custom", path: ["endTime"], message: "Use 24-hour time" });
      if (v.startTime && v.endTime && end === v.startDate && v.endTime <= v.startTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "End must be after start" });
    }
  });
type Values = z.infer<typeof schema>;

const AUDIENCE_ROLES: Role[] = ["parent", "student", "teacher", "form_tutor", "accountant", "admissions_officer", "hr_manager", "librarian", "transport_manager", "principal", "vice_principal", "admin"];

interface Props {
  open: boolean;
  onClose: () => void;
  event: CalendarEvent | null;
  /** Pre-fill the date when adding from a selected day. */
  defaultDate: string;
}

export function EventModal({ open, onClose, event, defaultDate }: Props) {
  const classes = useClasses();
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });

  useEffect(() => {
    if (!open) return;
    reset(
      event
        ? {
            title: event.title, type: event.type as Values["type"], allDay: event.allDay, startDate: event.startDate,
            endDate: event.endDate, startTime: event.startTime ?? "", endTime: event.endTime ?? "",
            location: event.location, description: event.description, audienceRoles: event.audienceRoles, classes: event.classes,
          }
        : { title: "", type: "event", allDay: true, startDate: defaultDate, endDate: "", startTime: "", endTime: "", location: "", description: "", audienceRoles: [], classes: [] }
    );
  }, [open, event, defaultDate, reset]);

  const allDay = useWatch({ control, name: "allDay" });
  const save = useCalendarMutation((v: Values) => {
    const body: EventInput = {
      title: v.title, type: v.type, allDay: v.allDay, startDate: v.startDate, endDate: v.endDate || v.startDate,
      location: v.location || undefined, description: v.description || undefined,
      startTime: v.allDay ? null : v.startTime || null, endTime: v.allDay ? null : v.endTime || null,
      audienceRoles: v.audienceRoles, classes: v.classes,
    };
    return event ? calendarApi.update(event._id, body) : calendarApi.create(body);
  });
  const remove = useCalendarMutation((id: string) => calendarApi.remove(id));

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(v);
      toast.success(event ? "Event updated" : "Event added");
      onClose();
    } catch { /* shown inline */ }
  });
  const onDelete = async () => {
    if (!event || !window.confirm(`Delete "${event.title}"?`)) return;
    try { await remove.mutateAsync(event._id); toast.success("Event deleted"); onClose(); }
    catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={event ? "Edit event" : "Add to the calendar"}
      footer={
        <>
          {event && <Button variant="ghost" className="mr-auto text-danger" onClick={onDelete} loading={remove.isPending}><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete</Button>}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>{event ? "Save changes" : "Add event"}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <TextField label="Title" required placeholder="Inter-house sports day" error={errors.title?.message} {...register("title")} />
          <SelectField label="Type" {...register("type")}>
            {EVENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_META[t].label}</option>)}
          </SelectField>
        </div>

        <Controller control={control} name="allDay" render={({ field }) => (
          <Checkbox label="All day" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
        )} />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starts" type="date" required error={errors.startDate?.message} {...register("startDate")} />
          <TextField label="Ends" type="date" hint="Leave blank for a single day." error={errors.endDate?.message} {...register("endDate")} />
          {!allDay && (
            <>
              <TextField label="Start time" type="time" required error={errors.startTime?.message} {...register("startTime")} />
              <TextField label="End time" type="time" error={errors.endTime?.message} {...register("endTime")} />
            </>
          )}
        </div>

        <TextField label="Location" placeholder="Main Hall" error={errors.location?.message} {...register("location")} />
        <Textarea label="Details" rows={3} placeholder="What should people know or bring?" error={errors.description?.message} {...register("description")} />

        <fieldset className="rounded-control border border-line p-4">
          <legend className="px-1 text-sm font-medium text-fg">Who can see this?</legend>
          <p className="mb-3 text-xs text-fg-subtle">Leave everything unticked to show it to everyone. Ticking roles and/or classes narrows it down.</p>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">Roles</p>
          <Controller control={control} name="audienceRoles" render={({ field }) => (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              {AUDIENCE_ROLES.map((r) => (
                <Checkbox
                  key={r}
                  label={ROLE_LABELS[r]}
                  checked={field.value.includes(r)}
                  onCheckedChange={(c) => field.onChange(c === true ? [...field.value, r] : field.value.filter((x) => x !== r))}
                />
              ))}
            </div>
          )} />
          <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-fg-subtle">Classes</p>
          <Controller control={control} name="classes" render={({ field }) => (
            <div className="grid max-h-36 grid-cols-2 gap-x-4 gap-y-2.5 overflow-y-auto sm:grid-cols-3">
              {(classes.data ?? []).map((c) => (
                <Checkbox
                  key={c._id}
                  label={c.name}
                  checked={field.value.includes(c._id)}
                  onCheckedChange={(on) => field.onChange(on === true ? [...field.value, c._id] : field.value.filter((x) => x !== c._id))}
                />
              ))}
              {classes.data?.length === 0 && <p className="col-span-full text-sm text-fg-muted">No classes yet.</p>}
            </div>
          )} />
        </fieldset>
      </form>
    </Modal>
  );
}
