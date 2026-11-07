import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { HeartPulse, Pencil, Phone, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { studentProfileApi, type HealthInfo } from "./api";
import { BLOOD_GROUPS, GENOTYPES } from "./meta";
import { useStudentMutation } from "./hooks";

const schema = z.object({
  bloodGroup: z.string(),
  genotype: z.string(),
  allergies: z.string().max(500),
  conditions: z.string().max(500),
  medications: z.string().max(500),
  dietaryNotes: z.string().max(300),
  doctorName: z.string().max(100),
  doctorPhone: z.string().max(30),
  emergencyContactName: z.string().max(100),
  emergencyContactPhone: z.string().max(30),
  authorisedPickup: z.array(z.object({ name: z.string().trim().min(1, "Name is required").max(100), relationship: z.string().max(60).optional(), phone: z.string().max(30).optional() })).max(6),
});
type Values = z.infer<typeof schema>;

function Fact({ label, value }: { label: string; value?: string }) {
  const t = useT();
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-fg-subtle">{t(label)}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-sm text-fg">{value || <span className="text-fg-subtle">{t("Not recorded")}</span>}</dd>
    </div>
  );
}

function HealthModal({ studentId, health, open, onClose }: { studentId: string; health: HealthInfo; open: boolean; onClose: () => void }) {
  const t = useT();
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) as never });
  const pickup = useFieldArray({ control, name: "authorisedPickup" });
  useEffect(() => {
    if (open) reset({ ...health, authorisedPickup: health.authorisedPickup.map((p) => ({ name: p.name, relationship: p.relationship ?? "", phone: p.phone ?? "" })) });
  }, [open, health, reset]);

  const save = useStudentMutation((v: Values) => studentProfileApi.updateHealth(studentId, v));
  const submit = handleSubmit(async (v) => {
    try { await save.mutateAsync(v); toast.success(t("Health details saved")); onClose(); } catch { /* inline */ }
  });

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-2xl" title={t("Health & emergency details")} description={t("Keep this up to date. Staff rely on it in an emergency.")}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Blood group" {...register("bloodGroup")}><option value="">Not known</option>{BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}</SelectField>
          <SelectField label="Genotype" {...register("genotype")}><option value="">Not known</option>{GENOTYPES.map((g) => <option key={g}>{g}</option>)}</SelectField>
        </div>
        <Textarea label="Allergies" rows={2} placeholder={t("e.g. Peanuts (severe), penicillin")} error={errors.allergies?.message} {...register("allergies")} />
        <Textarea label="Medical conditions" rows={2} placeholder={t("e.g. Asthma, epilepsy")} error={errors.conditions?.message} {...register("conditions")} />
        <Textarea label="Regular medication" rows={2} placeholder={t("Name, dose and when")} error={errors.medications?.message} {...register("medications")} />
        <TextField label="Dietary needs" error={errors.dietaryNotes?.message} {...register("dietaryNotes")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Family doctor" {...register("doctorName")} />
          <TextField label="Doctor's phone" type="tel" {...register("doctorPhone")} />
          <TextField label="Emergency contact" {...register("emergencyContactName")} />
          <TextField label="Emergency phone" type="tel" {...register("emergencyContactPhone")} />
        </div>

        <fieldset className="rounded-control border border-line p-4">
          <legend className="px-1 text-sm font-medium text-fg">{t("Authorised to collect from school")}</legend>
          <p className="mb-3 text-xs text-fg-subtle">{t("Besides the guardians on file. Up to 6 people.")}</p>
          <div className="space-y-3">
            {pickup.fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-[1fr_1fr_1fr_auto] items-start gap-2">
                <TextField label="Name" className="[&>label]:sr-only" placeholder={t("Name")} error={errors.authorisedPickup?.[i]?.name?.message} {...register(`authorisedPickup.${i}.name`)} />
                <TextField label="Relationship" className="[&>label]:sr-only" placeholder={t("Relationship")} {...register(`authorisedPickup.${i}.relationship`)} />
                <TextField label="Phone" className="[&>label]:sr-only" placeholder={t("Phone")} type="tel" {...register(`authorisedPickup.${i}.phone`)} />
                <Button type="button" variant="ghost" size="icon" aria-label={t("Remove person {n}", { n: i + 1 })} onClick={() => pickup.remove(i)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
          {pickup.fields.length < 6 && (
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => pickup.append({ name: "", relationship: "", phone: "" })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {t("Add a person")}
            </Button>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}

export function HealthTab({ studentId, health, canEdit }: { studentId: string; health: HealthInfo; canEdit: boolean }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("Medical information is private. Only staff who need it for this student's safety, and their guardians, can see it.")}
        </p>
        {canEdit && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card><CardContent>
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-medium text-fg"><HeartPulse className="h-5 w-5 text-accent-strong" aria-hidden="true" /> {t("Medical")}</h2>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Fact label="Blood group" value={health.bloodGroup} />
            <Fact label="Genotype" value={health.genotype} />
            <div className="sm:col-span-2"><Fact label="Allergies" value={health.allergies} /></div>
            <div className="sm:col-span-2"><Fact label="Conditions" value={health.conditions} /></div>
            <div className="sm:col-span-2"><Fact label="Regular medication" value={health.medications} /></div>
            <div className="sm:col-span-2"><Fact label="Dietary needs" value={health.dietaryNotes} /></div>
          </dl>
        </CardContent></Card>

        <div className="space-y-5">
          <Card><CardContent>
            <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-medium text-fg"><Phone className="h-5 w-5 text-accent-strong" aria-hidden="true" /> {t("Contacts")}</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Emergency contact" value={health.emergencyContactName} />
              <Fact label="Emergency phone" value={health.emergencyContactPhone} />
              <Fact label="Family doctor" value={health.doctorName} />
              <Fact label="Doctor's phone" value={health.doctorPhone} />
            </dl>
          </CardContent></Card>
          <Card><CardContent>
            <h2 className="mb-3 font-display text-lg font-medium text-fg">{t("Authorised to collect")}</h2>
            {health.authorisedPickup.length === 0 ? (
              <p className="text-sm text-fg-muted">{t("Only the guardians on file.")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {health.authorisedPickup.map((p, i) => (
                  <li key={i} className="py-2 text-sm"><span className="font-medium text-fg">{p.name}</span>{p.relationship ? <span className="text-fg-muted"> · {p.relationship}</span> : null}{p.phone ? <span className="text-fg-subtle"> · {p.phone}</span> : null}</li>
                ))}
              </ul>
            )}
          </CardContent></Card>
        </div>
      </div>
      {health.updatedAt && <p className="text-xs text-fg-subtle">{t("Last updated {date}", { date: formatDay(health.updatedAt) })}</p>}
      {canEdit && <HealthModal studentId={studentId} health={health} open={editing} onClose={() => setEditing(false)} />}
    </div>
  );
}
