import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { visitorApi } from "@/api/visitorApi";
import type { Collector, IdType, Purpose, Visit } from "@/types/visitors";
import { useVisitAction } from "./hooks";
import { ID_LABEL, PURPOSES, PURPOSE_LABEL } from "./labels";

const blank = { name: "", phone: "", organisation: "", purpose: "meeting" as Purpose, host: null as { id: string; name: string } | null, hostSearch: "", student: null as { id: string; name: string } | null, studentSearch: "", collectorKey: "", someoneElse: false, vehiclePlate: "", idType: "none" as IdType, idLast4: "", notes: "" };

/** Sign a visitor in at the gate. For a collection, the person is checked against the student's authorised list. */
export function CheckInModal({ open, expected, onClose }: { open: boolean; expected: Visit | null; onClose: () => void }) {
  const t = useT();
  const [f, setF] = useState(blank);
  const [override, setOverride] = useState(false);
  const checkIn = useVisitAction((v: typeof f & { override: boolean }) => visitorApi.checkIn({
    visitorId: expected?._id, name: v.name || undefined, phone: v.phone || undefined, organisation: v.organisation || undefined, purpose: v.purpose, hostId: v.host?.id,
    studentId: v.purpose === "collect_student" ? v.student?.id : undefined, collectorKey: v.purpose === "collect_student" && !v.someoneElse ? v.collectorKey || undefined : undefined,
    override: v.override, vehiclePlate: v.vehiclePlate || undefined, idType: v.idType, idLast4: v.idLast4 || undefined, notes: v.notes || undefined,
  }));
  useEffect(() => {
    if (!open) return;
    setOverride(false); checkIn.reset();
    setF(expected ? { ...blank, name: expected.name, phone: expected.phone, organisation: expected.organisation, purpose: expected.purpose, host: expected.host } : blank);
  }, [open, expected]); // eslint-disable-line react-hooks/exhaustive-deps

  const hosts = useQuery({ queryKey: ["visitors", "hosts", f.hostSearch], queryFn: () => visitorApi.hosts(f.hostSearch), enabled: open && f.hostSearch.trim().length >= 2 });
  const students = useQuery({ queryKey: ["visitors", "students", f.studentSearch], queryFn: () => visitorApi.students(f.studentSearch), enabled: open && f.purpose === "collect_student" && f.studentSearch.trim().length >= 2 && !f.student });
  const collectors = useQuery({ queryKey: ["visitors", "collectors", f.student?.id], queryFn: () => visitorApi.collectors(f.student!.id), enabled: open && f.purpose === "collect_student" && Boolean(f.student) });
  const collecting = f.purpose === "collect_student";
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const unlisted = collecting && f.someoneElse;
  const ready = collecting ? Boolean(f.student) && (f.someoneElse ? Boolean(f.name.trim()) : Boolean(f.collectorKey)) : Boolean(f.name.trim());
  const submit = async () => {
    try {
      const r = await checkIn.mutateAsync({ ...f, override });
      toast.success(t("Signed in. Badge {badge}", { badge: r.visitor.badge }));
      onClose();
    } catch (err) {
      const msg = getErrorMessage(err);
      if (/isn't on this student's authorised list/.test(msg)) setOverride(true); // show the confirm step; the message is already inline
    }
  };
  const pick = (c: Collector) => set({ collectorKey: c.key, someoneElse: false, name: c.name, phone: c.phone });

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-xl" title={expected ? "Sign in expected visitor" : "Sign in a visitor"} description="Check their ID, then write the badge number on the pass."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} disabled={!ready} loading={checkIn.isPending}>{unlisted && override ? "Sign in anyway" : "Sign visitor in"}</Button></>}>
      <div className="space-y-4">
        {checkIn.isError && <Alert type="error">{getErrorMessage(checkIn.error)}</Alert>}
        <SelectField label="Why are they here?" value={f.purpose} onChange={(e) => set({ purpose: e.target.value as Purpose, collectorKey: "", someoneElse: false })}>
          {PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}
        </SelectField>

        {collecting && (
          <div className="space-y-3 rounded-card border border-line p-3">
            {f.student ? (
              <p className="flex items-center justify-between text-sm"><span><span className="text-fg-muted">{t("Student")}: </span><strong className="text-fg">{f.student.name}</strong></span><Button size="sm" variant="ghost" onClick={() => set({ student: null, collectorKey: "", name: "", phone: "" })}>Change</Button></p>
            ) : (
              <div className="space-y-2">
                <TextField label="Find the student" placeholder={t("Name or student number")} value={f.studentSearch} onChange={(e) => set({ studentSearch: e.target.value })} />
                <ul className="divide-y divide-line rounded-control border border-line empty:hidden">
                  {students.data?.map((s) => <li key={s.id}><button type="button" onClick={() => set({ student: { id: s.id, name: s.name }, studentSearch: "" })} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-sunken"><span>{s.name}</span><span className="text-fg-subtle">{s.studentId}{s.className ? ` · ${s.className}` : ""}</span></button></li>)}
                </ul>
              </div>
            )}
            {f.student && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-fg">{t("Who is collecting?")}</legend>
                {collectors.data?.people.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-center gap-3 rounded-control border border-line px-3 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
                    <input type="radio" name="collector" className="h-4 w-4 accent-[var(--color-primary)]" checked={f.collectorKey === c.key && !f.someoneElse} onChange={() => pick(c)} />
                    <span className="text-fg">{c.name} <span className="text-fg-muted">· {c.relationship}{c.phone ? ` · ${c.phone}` : ""}</span></span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-3 rounded-control border border-dashed border-warning/60 px-3 py-2 text-sm has-[:checked]:bg-warning-soft">
                  <input type="radio" name="collector" className="h-4 w-4 accent-[var(--color-primary)]" checked={f.someoneElse} onChange={() => set({ someoneElse: true, collectorKey: "", name: "", phone: "" })} />
                  <span className="text-fg">{t("Someone else (not on the list)")}</span>
                </label>
                {f.someoneElse && <Alert type="warning">{t("Call a parent to confirm before releasing the child. The family will be told right away.")}</Alert>}
              </fieldset>
            )}
          </div>
        )}

        {(!collecting || f.someoneElse) && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Visitor's name" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} className="sm:col-span-2" />
            <TextField label="Phone (optional)" type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
            {!collecting && <TextField label="Organisation (optional)" value={f.organisation} onChange={(e) => set({ organisation: e.target.value })} />}
          </div>
        )}

        {!collecting && (
          <div className="space-y-2">
            {f.host ? (
              <p className="flex items-center justify-between rounded-control border border-line px-3 py-2 text-sm"><span><span className="text-fg-muted">{t("To see")}: </span><strong className="text-fg">{f.host.name}</strong></span><Button size="sm" variant="ghost" onClick={() => set({ host: null })}>Change</Button></p>
            ) : (
              <>
                <TextField label="Who are they here to see? (optional)" placeholder={t("Start typing a staff member's name")} value={f.hostSearch} onChange={(e) => set({ hostSearch: e.target.value })} />
                <ul className="divide-y divide-line rounded-control border border-line empty:hidden">
                  {hosts.data?.map((h) => <li key={h.id}><button type="button" onClick={() => set({ host: { id: h.id, name: h.name }, hostSearch: "" })} className="w-full px-3 py-2 text-left text-sm hover:bg-sunken">{h.name}</button></li>)}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="ID checked" value={f.idType} onChange={(e) => set({ idType: e.target.value as IdType })}>
            {(Object.keys(ID_LABEL) as IdType[]).map((k) => <option key={k} value={k}>{ID_LABEL[k]}</option>)}
          </SelectField>
          <TextField label="Last 4 of the ID" maxLength={4} value={f.idLast4} onChange={(e) => set({ idLast4: e.target.value })} hint="Never write the whole number." disabled={f.idType === "none"} />
          <TextField label="Vehicle plate (optional)" value={f.vehiclePlate} onChange={(e) => set({ vehiclePlate: e.target.value })} maxLength={20} />
        </div>
      </div>
    </Modal>
  );
}
