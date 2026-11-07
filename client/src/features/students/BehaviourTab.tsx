import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { studentProfileApi, type BehaviourRecord } from "./api";
import { CATEGORY_LABEL, KIND_META } from "./meta";
import { useStudentMutation } from "./hooks";

const schema = z.object({
  kind: z.enum(["merit", "concern", "sanction"]),
  category: z.enum(["academic", "conduct", "punctuality", "uniform", "leadership", "kindness", "safety", "other"]),
  points: z.coerce.number().int().min(0, "Points can't be negative").max(10, "Use 10 points or fewer"),
  date: z.string().min(1, "Choose a date"),
  description: z.string().trim().min(3, "Describe what happened").max(1000),
  staffOnly: z.boolean(),
});
type Values = z.infer<typeof schema>;
const todayISO = () => new Date().toLocaleDateString("en-CA");

function RecordModal({ studentId, record, open, onClose }: { studentId: string; record: BehaviourRecord | null; open: boolean; onClose: () => void }) {
  const t = useT();
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });
  useEffect(() => {
    if (!open) return;
    reset(record
      ? { kind: record.kind, category: record.category, points: Math.abs(record.points), date: record.date, description: record.description, staffOnly: record.staffOnly }
      : { kind: "merit", category: "academic", points: 1, date: todayISO(), description: "", staffOnly: false });
  }, [open, record, reset]);

  const save = useStudentMutation((v: Values) => (record ? studentProfileApi.updateBehaviour(studentId, record._id, v) : studentProfileApi.addBehaviour(studentId, v)));
  const submit = handleSubmit(async (v) => {
    try { await save.mutateAsync(v); toast.success(t(record ? "Updated" : "Recorded")); onClose(); } catch { /* inline */ }
  });

  return (
    <Modal open={open} onClose={onClose} title={t(record ? "Edit entry" : "Record behaviour")} description={t("Merits add points; concerns and sanctions subtract them.")}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>{t(record ? "Save" : "Record")}</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Type" {...register("kind")}>{Object.entries(KIND_META).map(([k, m]) => <option key={k} value={k}>{t(m.label)}</option>)}</SelectField>
          <SelectField label="Category" {...register("category")}>{Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</SelectField>
          <TextField label={t("Points (0–10)")} type="number" min={0} max={10} inputMode="numeric" error={errors.points?.message as string | undefined} {...register("points")} />
          <TextField label="Date" type="date" max={todayISO()} error={errors.date?.message} {...register("date")} />
        </div>
        <Textarea label={t("What happened?")} required rows={3} error={errors.description?.message} {...register("description")} />
        <Controller control={control} name="staffOnly" render={({ field }) => (
          <Checkbox label={t("Staff only")} description={t("Hide this from the student and their parents.")} checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
        )} />
      </form>
    </Modal>
  );
}

export function BehaviourTab({ studentId }: { studentId: string }) {
  const t = useT();
  const [editing, setEditing] = useState<{ record: BehaviourRecord | null } | null>(null);
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["student", studentId, "behaviour"], queryFn: () => studentProfileApi.behaviour(studentId) });
  const remove = useStudentMutation((id: string) => studentProfileApi.deleteBehaviour(studentId, id));

  const onDelete = async (r: BehaviourRecord) => {
    if (!window.confirm(t("Remove this entry from the student's record?"))) return;
    try { await remove.mutateAsync(r._id); toast.success(t("Removed")); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  const records = data?.records ?? [];
  const merits = records.filter((r) => r.points > 0).reduce((n, r) => n + r.points, 0);
  const concerns = records.filter((r) => r.points < 0).reduce((n, r) => n + Math.abs(r.points), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted" aria-live="polite">
          <span className="font-medium text-success">+{t("{n} merit points", { n: merits })}</span> · <span className="font-medium text-warning">−{t("{n} concern points", { n: concerns })}</span>
        </p>
        {data?.canRecord && <Button onClick={() => setEditing({ record: null })}><Plus className="h-4 w-4" aria-hidden="true" /> {t("Record")}</Button>}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-40 rounded-card" />}
      {data && records.length === 0 && (
        <p className="rounded-card border border-dashed border-line-strong p-10 text-center text-sm text-fg-muted">{t("Nothing recorded yet.")}</p>
      )}

      <ul className="space-y-3">
        {records.map((r) => {
          const { Icon, chip, label } = KIND_META[r.kind];
          return (
            <li key={r._id} className="flex gap-4 rounded-card border border-line bg-surface p-4 shadow-soft">
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", chip)}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-fg">{t(label)} · {t(CATEGORY_LABEL[r.category])}</p>
                  <span className={cn("text-sm font-semibold tabular-nums", r.points > 0 ? "text-success" : r.points < 0 ? "text-warning" : "text-fg-subtle")}>{r.points > 0 ? `+${r.points}` : r.points}</span>
                  {r.staffOnly && <Badge tone="neutral"><EyeOff className="h-3 w-3" aria-hidden="true" /> {t("Staff only")}</Badge>}
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-fg-muted">{r.description}</p>
                <p className="mt-1.5 text-xs text-fg-subtle">{formatDay(r.date)} · {r.recordedBy}</p>
              </div>
              {r.canEdit && (
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" aria-label={t("Edit entry")} onClick={() => setEditing({ record: r })}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label={t("Remove entry")} onClick={() => onDelete(r)}><Trash2 className="h-4 w-4 text-danger" /></Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {data?.canRecord && <RecordModal studentId={studentId} record={editing?.record ?? null} open={Boolean(editing)} onClose={() => setEditing(null)} />}
    </div>
  );
}
