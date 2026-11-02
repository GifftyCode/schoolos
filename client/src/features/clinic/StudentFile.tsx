import { useState } from "react";
import { AlertTriangle, Phone } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { clinicApi } from "@/api/clinicApi";
import { formatDay, formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { OUTCOME_LABEL, type StudentHit } from "@/types/clinic";
import { useClinicMutation, useStudentFile } from "./hooks";

const tel = (p: string) => `tel:${p.replace(/\s+/g, "")}`;

/** Everything about one child the nurse needs: health details, who to call, past visits and vaccinations. */
export function StudentFile({ id, onClose, onVisit }: { id: string; onClose: () => void; onVisit: (who: StudentHit) => void }) {
  const { data, isLoading, isError, error } = useStudentFile(id);
  const [vaccine, setVaccine] = useState({ vaccine: "", dose: "", dateGiven: "" });
  const [err, setErr] = useState<string>();
  const add = useClinicMutation(() => clinicApi.addVaccine(id, { vaccine: vaccine.vaccine.trim(), dose: vaccine.dose || undefined, dateGiven: vaccine.dateGiven }));
  const remove = useClinicMutation((rid: string) => clinicApi.removeVaccine(rid));

  if (isLoading) return <Modal open onClose={onClose} title="Loading…"><Skeleton className="h-48" /></Modal>;
  if (isError || !data) return <Modal open onClose={onClose} title="Student"><Alert type="error">{getErrorMessage(error)}</Alert></Modal>;
  const { student: s } = data;
  const submit = async () => {
    setErr(undefined);
    if (!vaccine.vaccine.trim()) return setErr("Which vaccine?");
    if (!vaccine.dateGiven) return setErr("When was it given?");
    try { await add.mutateAsync(undefined); setVaccine({ vaccine: "", dose: "", dateGiven: "" }); toast.success("Vaccination recorded"); } catch (e) { setErr(getErrorMessage(e)); }
  };

  return (
    <Modal open onClose={onClose} title={s.name} description={`${s.studentId}${s.className ? ` · ${s.className}` : ""}`} maxWidth="max-w-3xl">
      <div className="space-y-6">
        <div className="flex justify-end"><Button size="sm" onClick={() => onVisit({ id: s.id, name: s.name, studentId: s.studentId, className: s.className, allergies: s.allergies, conditions: s.conditions, medications: s.medications })}>Record a visit</Button></div>
        {(s.allergies || s.conditions || s.medications) && (
          <div className="rounded-control border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="note">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Important</p>
            <ul className="mt-1 space-y-0.5">{s.allergies && <li>Allergies: {s.allergies}</li>}{s.conditions && <li>Conditions: {s.conditions}</li>}{s.medications && <li>Regular medication: {s.medications}</li>}</ul>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          {[["Blood group", s.bloodGroup], ["Genotype", s.genotype], ["Date of birth", s.dateOfBirth ? formatDay(s.dateOfBirth) : ""], ["Diet", s.dietaryNotes], ["Family doctor", s.doctorName], ["Doctor's phone", s.doctorPhone]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-fg-subtle">{k}</dt><dd className="font-medium text-fg">{v}</dd></div>
          ))}
        </dl>

        <section aria-labelledby="who-h" className="space-y-2">
          <h3 id="who-h" className="font-display text-base font-medium text-fg">Who to call</h3>
          <ul className="divide-y divide-line rounded-control border border-line">{data.contacts.map((c, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"><span className="text-fg">{c.name} <span className="text-xs text-fg-subtle">{c.relationship}</span></span>{c.phone ? <a href={tel(c.phone)} className="inline-flex items-center gap-1 text-accent-strong hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{c.phone}</a> : <span className="text-xs text-fg-subtle">No number</span>}</li>
          ))}</ul>
          {data.pickup.length > 0 && <p className="text-xs text-fg-muted">Authorised to collect: {data.pickup.map((p) => `${p.name}${p.relationship ? ` (${p.relationship})` : ""}`).join(", ")}</p>}
        </section>

        <section aria-labelledby="vax-h" className="space-y-2">
          <h3 id="vax-h" className="font-display text-base font-medium text-fg">Vaccinations</h3>
          {data.immunisations.length === 0 ? <p className="text-sm text-fg-muted">None recorded.</p> : (
            <ul className="divide-y divide-line rounded-control border border-line" aria-label="Vaccinations">{data.immunisations.map((i) => (
              <li key={i._id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span className="text-fg">{i.vaccine}{i.dose ? ` (dose ${i.dose})` : ""} <span className="text-xs text-fg-subtle">{formatDay(i.dateGiven)}{i.batch ? ` · batch ${i.batch}` : ""}</span></span>
                <Button size="sm" variant="ghost" className="text-danger" aria-label={`Remove ${i.vaccine} vaccination`} onClick={() => { if (window.confirm(`Remove the ${i.vaccine} record? Only do this if it was entered by mistake.`)) void remove.mutateAsync(i._id).then(() => toast.success("Removed")).catch((e) => toast.error(getErrorMessage(e))); }}>Remove</Button></li>
            ))}</ul>
          )}
          {err && <Alert type="error">{err}</Alert>}
          <div className="grid grid-cols-[1fr_5rem_9rem_auto] items-end gap-2">
            <TextField label="Vaccine" value={vaccine.vaccine} onChange={(e) => setVaccine({ ...vaccine, vaccine: e.target.value })} placeholder="Measles" />
            <TextField label="Dose" value={vaccine.dose} onChange={(e) => setVaccine({ ...vaccine, dose: e.target.value })} />
            <TextField label="Date given" type="date" value={vaccine.dateGiven} onChange={(e) => setVaccine({ ...vaccine, dateGiven: e.target.value })} />
            <Button variant="secondary" onClick={submit} loading={add.isPending}>Add</Button>
          </div>
        </section>

        <section aria-labelledby="hist-h" className="space-y-2">
          <h3 id="hist-h" className="font-display text-base font-medium text-fg">Visits</h3>
          {data.visits.length === 0 ? <p className="text-sm text-fg-muted">No visits yet.</p> : (
            <ul className="divide-y divide-line rounded-control border border-line" aria-label="Past visits">{data.visits.map((v) => (
              <li key={v._id} className="space-y-1 px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-fg">{v.complaint}</span><Badge tone={v.outcome === "emergency" ? "danger" : v.outcome === "sent_home" || v.outcome === "referred" ? "warning" : "neutral"}>{OUTCOME_LABEL[v.outcome]}</Badge></div>
                <p className="text-xs text-fg-subtle">{formatDateTime(v.visitedAt)}{v.temperature ? ` · ${v.temperature}°C` : ""}{v.medications.length ? ` · ${v.medications.map((m) => m.name).join(", ")}` : ""}</p>
                {v.treatment && <p className="text-fg-muted">{v.treatment}</p>}
              </li>
            ))}</ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
