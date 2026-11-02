import { useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { clinicApi } from "@/api/clinicApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { OUTCOME_LABEL, type Outcome, type StudentHit } from "@/types/clinic";
import { useClinicMutation, useStock } from "./hooks";

interface MedRow { name: string; dose: string; stock: string; quantity: string }

/** Record a visit: find the child (their allergies and conditions show straight away), then what happened. */
export function VisitModal({ onClose, start }: { onClose: () => void; start?: StudentHit | null }) {
  const stock = useStock();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [who, setWho] = useState<StudentHit | null>(start ?? null);
  const [f, setF] = useState({ complaint: "", symptoms: "", temperature: "", pulse: "", assessment: "", treatment: "", outcome: "" as Outcome | "", followUpDate: "", notes: "" });
  const [meds, setMeds] = useState<MedRow[]>([]);
  const [err, setErr] = useState<string>();
  const save = useClinicMutation((b: Parameters<typeof clinicApi.record>[0]) => clinicApi.record(b));

  const search = async (v: string) => { setQ(v); setWho(null); setHits(v.trim().length >= 2 ? await clinicApi.findStudents(v.trim()).catch(() => []) : []); };
  const t = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });
  const setMed = (i: number, patch: Partial<MedRow>) => setMeds(meds.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const pickStock = (i: number, id: string) => { const item = stock.data?.items.find((s) => s.id === id); setMed(i, { stock: id, name: item ? item.name : meds[i]!.name }); };

  const submit = async () => {
    setErr(undefined);
    if (!who) return setErr("Choose the child first.");
    if (f.complaint.trim().length < 2) return setErr("What was the problem?");
    if (!f.outcome) return setErr("Say what happened next.");
    if (meds.some((m) => !m.name.trim())) return setErr("Name each medicine, or remove the empty row.");
    try {
      const res = await save.mutateAsync({
        studentId: who.id, complaint: f.complaint.trim(), symptoms: f.symptoms || undefined, temperature: f.temperature ? Number(f.temperature) : "", pulse: f.pulse ? Number(f.pulse) : "",
        assessment: f.assessment || undefined, treatment: f.treatment || undefined, outcome: f.outcome, notes: f.notes || undefined, followUpDate: f.followUpDate || undefined,
        medications: meds.map((m) => ({ name: m.name.trim(), dose: m.dose || undefined, ...(m.stock ? { stockItem: m.stock, quantity: Number(m.quantity || 1) } : {}) })),
      });
      toast.success(res.visit.parentNotifiedAt ? "Visit recorded and the family told" : "Visit recorded");
      onClose();
    } catch (e) { setErr(getErrorMessage(e)); }
  };

  return (
    <Modal open onClose={onClose} title="Record a sick bay visit" maxWidth="max-w-3xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save visit</Button></>}>
      <div className="space-y-5">
        {err && <Alert type="error">{err}</Alert>}
        {!who ? (
          <>
            <TextField label="Find the child" type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Name or student ID" autoFocus />
            {hits.length > 0 && <ul className="divide-y divide-line rounded-control border border-line" aria-label="Matching children">{hits.map((h) => (
              <li key={h.id}><button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-sunken" onClick={() => setWho(h)}><span>{h.name} <span className="text-xs text-fg-subtle">{h.studentId}{h.className ? ` · ${h.className}` : ""}</span></span>{h.allergies && <span className="text-xs font-medium text-danger">Allergies</span>}</button></li>
            ))}</ul>}
          </>
        ) : (
          <div className="space-y-2" role="status">
            <p className="text-sm"><strong className="text-fg">{who.name}</strong> · {who.studentId}{who.className ? ` · ${who.className}` : ""} <button type="button" className="ml-2 text-xs text-accent-strong hover:underline" onClick={() => setWho(null)}>Change</button></p>
            {(who.allergies || who.conditions || who.medications) && (
              <div className="rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
                <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Check before treating</p>
                <ul className="mt-1 space-y-0.5">
                  {who.allergies && <li>Allergies: {who.allergies}</li>}
                  {who.conditions && <li>Conditions: {who.conditions}</li>}
                  {who.medications && <li>Regular medication: {who.medications}</li>}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="What's the problem?" required {...t("complaint")} placeholder="Headache, cut knee, stomach ache…" />
          <SelectField label="What happened next?" required {...t("outcome")}><option value="">Choose…</option>{(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}</SelectField>
          <TextField label="Temperature (°C)" type="number" step="0.1" min="30" max="45" {...t("temperature")} />
          <TextField label="Pulse (beats per minute)" type="number" min="20" max="250" {...t("pulse")} />
        </div>
        <Textarea label="Symptoms" rows={2} {...(t("symptoms") as object)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Textarea label="Assessment" rows={2} {...(t("assessment") as object)} />
          <Textarea label="Treatment given" rows={2} {...(t("treatment") as object)} />
        </div>

        <fieldset className="space-y-3">
          <legend className="font-display text-base font-medium text-fg">Medicine given</legend>
          <ul className="space-y-2" aria-label="Medicines">
            {meds.map((m, i) => (
              <li key={i} className="grid grid-cols-[1fr_1fr_6rem_5rem_auto] items-end gap-2">
                <SelectField label={`Medicine ${i + 1} from stock`} value={m.stock} onChange={(e) => pickStock(i, e.target.value)}><option value="">Not from stock</option>{stock.data?.items.filter((s) => !s.expired).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.quantity} {s.unit})</option>)}</SelectField>
                <TextField label={`Medicine ${i + 1} name`} value={m.name} onChange={(e) => setMed(i, { name: e.target.value })} />
                <TextField label={`Medicine ${i + 1} dose`} value={m.dose} onChange={(e) => setMed(i, { dose: e.target.value })} placeholder="1 tablet" />
                <TextField label={`Medicine ${i + 1} quantity`} type="number" min="0" step="any" value={m.quantity} disabled={!m.stock} onChange={(e) => setMed(i, { quantity: e.target.value })} placeholder={m.stock ? "1" : ""} />
                <Button variant="ghost" size="icon" aria-label={`Remove medicine ${i + 1}`} onClick={() => setMeds(meds.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
              </li>
            ))}
          </ul>
          {meds.length < 8 && <Button variant="secondary" size="sm" onClick={() => setMeds([...meds, { name: "", dose: "", stock: "", quantity: "" }])}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add medicine</Button>}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Follow up on" type="date" {...t("followUpDate")} />
          <Textarea label="Private notes" rows={2} {...(t("notes") as object)} hint="Only the clinic sees these. Parents don't." />
        </div>
        <p className="text-xs text-fg-subtle">The family is told straight away if the child is sent home, referred, given medicine or has a temperature of 38°C or more.</p>
      </div>
    </Modal>
  );
}
