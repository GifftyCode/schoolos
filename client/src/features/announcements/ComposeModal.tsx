import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Users } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { announcementApi } from "@/api/announcementApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLE_LABELS, type Role } from "@/utils/roles";
import { useClasses } from "@/features/timetable/hooks";
import type { Announcement, AnnouncementInput } from "@/types/announcements";
import { useAnnouncementMutation, useAudiencePreview } from "./hooks";
import { getRegion, displayLocale } from "@/lib/region";

const schema = z.object({
  title: z.string().trim().min(1, "Title is required").max(140),
  body: z.string().trim().min(1, "Write the announcement").max(5000),
  priority: z.enum(["normal", "urgent"]),
  expiresOn: z.string().optional(),
  audienceRoles: z.array(z.string()),
  classes: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

const AUDIENCE_ROLES: Role[] = ["parent", "student", "teacher", "form_tutor", "accountant", "admissions_officer", "hr_manager", "librarian", "transport_manager", "principal", "vice_principal", "admin"];

/** A date picked in the school's own day runs to the end of that day. */
const expiryISO = (day?: string) => (day ? new Date(`${day}T23:59:59`).toISOString() : null);
const toDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA") : "");

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString(displayLocale())} ${n === 1 ? one : many}`;

interface Props {
  open: boolean;
  onClose: () => void;
  /** null = new announcement. */
  announcement: Announcement | null;
}

export function ComposeModal({ open, onClose, announcement }: Props) {
  const classes = useClasses();
  const sent = announcement?.status === "published";
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });

  useEffect(() => {
    if (!open) return;
    reset(
      announcement
        ? { title: announcement.title, body: announcement.body, priority: announcement.priority, expiresOn: toDay(announcement.expiresAt), audienceRoles: announcement.audienceRoles, classes: announcement.classes }
        : { title: "", body: "", priority: "normal", expiresOn: "", audienceRoles: [], classes: [] }
    );
  }, [open, announcement, reset]);

  const roles = useWatch({ control, name: "audienceRoles" }) ?? [];
  const chosenClasses = useWatch({ control, name: "classes" }) ?? [];
  const urgent = useWatch({ control, name: "priority" }) === "urgent";
  const preview = useAudiencePreview(roles, chosenClasses, open && !sent);

  const save = useAnnouncementMutation(async ({ v, send }: { v: Values; send: boolean }) => {
    const body: AnnouncementInput = {
      title: v.title, body: v.body, priority: v.priority, expiresAt: expiryISO(v.expiresOn),
      audienceRoles: v.audienceRoles, classes: v.classes,
    };
    if (!announcement) return announcementApi.create({ ...body, publish: send });
    const updated = await announcementApi.update(announcement._id, sent ? { title: body.title, body: body.body, priority: body.priority, expiresAt: body.expiresAt } : body);
    return send ? announcementApi.publish(announcement._id) : updated;
  });

  const run = (send: boolean) =>
    handleSubmit(async (v) => {
      if (send) {
        const n = preview.data?.total;
        const who = n === undefined ? "the chosen audience" : plural(n, "person", "people");
        if (!window.confirm(`Send "${v.title}" to ${who} now? They'll be notified straight away and it can't be unsent.`)) return;
      }
      try {
        await save.mutateAsync({ v, send });
        toast.success(send ? "Announcement sent" : sent ? "Changes saved" : "Draft saved");
        onClose();
      } catch { /* shown inline */ }
    })();

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={announcement ? (sent ? "Edit announcement" : "Edit draft") : "New announcement"}
      description={sent ? "Fix the wording or expiry. People have already been told, so the audience is locked." : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {sent ? (
            <Button onClick={() => run(false)} loading={save.isPending}>Save changes</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => run(false)} loading={save.isPending}>Save draft</Button>
              <Button onClick={() => run(true)} loading={save.isPending}>Send now</Button>
            </>
          )}
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void run(false); }} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <TextField label="Title" required placeholder="School closed on Monday" error={errors.title?.message} {...register("title")} />
        <Textarea label="Message" required rows={6} placeholder="Write it the way you'd say it to a parent." error={errors.body?.message} {...register("body")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Priority" {...register("priority")}>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
          </SelectField>
          <TextField label="Hide after" type="date" hint="Optional. Leave blank to keep it in the feed." error={errors.expiresOn?.message} {...register("expiresOn")} />
        </div>
        {urgent && <Alert type="warning">Urgent announcements are marked as urgent in notifications and texts. Use them sparingly so they keep their meaning.</Alert>}

        {!sent && (
          <fieldset className="rounded-control border border-line p-4">
            <legend className="px-1 text-sm font-medium text-fg">Who should receive this?</legend>
            <p className="mb-3 text-xs text-fg-subtle">Leave everything unticked to send to the whole school. Ticking roles and/or classes narrows it down.</p>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">Roles</p>
            <Controller control={control} name="audienceRoles" render={({ field }) => (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                {AUDIENCE_ROLES.map((r) => (
                  <Checkbox key={r} label={ROLE_LABELS[r]} checked={field.value.includes(r)}
                    onCheckedChange={(c) => field.onChange(c === true ? [...field.value, r] : field.value.filter((x) => x !== r))} />
                ))}
              </div>
            )} />
            <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-fg-subtle">Classes</p>
            <Controller control={control} name="classes" render={({ field }) => (
              <div className="grid max-h-36 grid-cols-2 gap-x-4 gap-y-2.5 overflow-y-auto sm:grid-cols-3">
                {(classes.data ?? []).map((c) => (
                  <Checkbox key={c._id} label={c.name} checked={field.value.includes(c._id)}
                    onCheckedChange={(on) => field.onChange(on === true ? [...field.value, c._id] : field.value.filter((x) => x !== c._id))} />
                ))}
                {classes.data?.length === 0 && <p className="col-span-full text-sm text-fg-muted">No classes yet.</p>}
              </div>
            )} />
            <div className="mt-4 flex items-start gap-2 rounded-control bg-sunken px-3 py-2.5 text-sm" role="status" aria-live="polite">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              {preview.data ? (
                <span className="text-fg">
                  <strong>This will reach {plural(preview.data.total, "person", "people")}</strong>
                  {preview.data.total > 0 && (
                    <span className="text-fg-muted">
                      {" "}({Object.entries(preview.data.byRole).map(([r, n]) => `${n} ${ROLE_LABELS[r as Role]?.toLowerCase() ?? r}${n === 1 ? "" : "s"}`).join(", ")})
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-fg-muted">{preview.isError ? "Couldn't work out who this reaches." : "Counting…"}</span>
              )}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
