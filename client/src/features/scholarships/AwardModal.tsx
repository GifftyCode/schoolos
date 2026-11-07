import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { scholarshipApi } from "@/api/scholarshipApi";
import { settingsApi } from "@/api/settingsApi";
import { studentApi } from "@/api/studentApi";
import type { FeeCategory, ScholarshipCategory } from "@/types/scholarships";
import { useScholarshipAction } from "./hooks";

const CATEGORIES: ScholarshipCategory[] = ["academic", "sports", "arts", "need", "sibling", "staff_child", "sponsored", "other"];
const FEES: FeeCategory[] = ["tuition", "boarding", "transport", "meals", "activity", "examination", "registration", "other"];
const LABEL: Record<string, string> = { academic: "Academic merit", sports: "Sports", arts: "Arts", need: "Financial need", sibling: "Sibling discount", staff_child: "Staff child", sponsored: "Sponsored", other: "Other", tuition: "Tuition", boarding: "Boarding", transport: "Transport", meals: "Meals", activity: "Activities", examination: "Examinations", registration: "Registration" };

type Year = { _id: string; label: string; isCurrent?: boolean; terms: { _id: string; name: string }[] };
const blank = { student: null as { id: string; name: string } | null, search: "", name: "", category: "academic" as ScholarshipCategory, sponsor: "", kind: "percent" as "percent" | "fixed", value: "", covers: [] as FeeCategory[], cap: "", yearId: "", termIds: [] as string[], conditions: "", reviewDate: "", notes: "", applyNow: true };

/** Award a scholarship, bursary or fee concession to a student. */
export function AwardModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [f, setF] = useState(blank);
  const [matches, setMatches] = useState<{ _id: string; studentId: string; user: { firstName: string; lastName: string } }[]>([]);
  const years = useQuery({ queryKey: ["settings", "years"], queryFn: () => settingsApi.get().then((r: { data: { settings: { academicYears: Year[] } } }) => r.data.settings.academicYears), staleTime: 60_000, enabled: open });
  const award = useScholarshipAction((v: typeof f) => scholarshipApi.award({
    studentId: v.student!.id, academicYearId: v.yearId, name: v.name, category: v.category, sponsor: v.sponsor || undefined, kind: v.kind, value: Number(v.value),
    covers: v.covers, capPerInvoice: v.cap ? Number(v.cap) : null, termIds: v.termIds, conditions: v.conditions || undefined, reviewDate: v.reviewDate || null, notes: v.notes || undefined, applyNow: v.applyNow,
  }));

  useEffect(() => { if (open) { setF(blank); setMatches([]); award.reset(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && years.data && !f.yearId) setF((x) => ({ ...x, yearId: (years.data.find((y) => y.isCurrent) ?? years.data[0])?._id ?? "" })); }, [open, years.data, f.yearId]);

  const year = years.data?.find((y) => y._id === f.yearId);
  const search = async () => {
    if (!f.search.trim()) return;
    const { data } = await studentApi.list({ search: f.search, status: "active" });
    setMatches(data.items.slice(0, 8));
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const submit = async () => {
    if (!f.student) return;
    try {
      const r = await award.mutateAsync(f);
      toast.success(t(r.applied.length ? "Scholarship awarded and applied to {n} invoice(s)" : "Scholarship awarded. It will come off each invoice as it is issued.", { n: r.applied.length }));
      onClose();
    } catch { /* shown inline */ }
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-2xl" title="Award a scholarship" description="It comes off the student's fees automatically, invoice by invoice."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} disabled={!f.student || !f.name || !f.value} loading={award.isPending}>Award</Button></>}>
      <div className="space-y-4">
        {award.isError && <Alert type="error">{getErrorMessage(award.error)}</Alert>}

        {f.student ? (
          <p className="flex items-center justify-between rounded-control border border-line px-3 py-2 text-sm"><span><span className="text-fg-muted">{t("Student")}: </span><strong className="text-fg">{f.student.name}</strong></span><Button size="sm" variant="ghost" onClick={() => setF({ ...f, student: null })}>Change</Button></p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <TextField label="Find the student" placeholder={t("Name or student number")} value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} className="flex-1" />
              <Button type="button" variant="secondary" onClick={() => void search()}>Search</Button>
            </div>
            <ul className="divide-y divide-line rounded-control border border-line empty:hidden">
              {matches.map((m) => <li key={m._id}><button type="button" onClick={() => setF({ ...f, student: { id: m._id, name: `${m.user.firstName} ${m.user.lastName}` } })} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-sunken"><span>{m.user.firstName} {m.user.lastName}</span><span className="text-fg-subtle">{m.studentId}</span></button></li>)}
            </ul>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name of the award" placeholder={t("e.g. Academic Excellence Award")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} className="sm:col-span-2" />
          <SelectField label="Kind" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ScholarshipCategory })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
          </SelectField>
          <TextField label="Funded by (optional)" placeholder={t("e.g. Old Students' Association")} value={f.sponsor} onChange={(e) => setF({ ...f, sponsor: e.target.value })} />
          <SelectField label="Takes off" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "percent" | "fixed" })}>
            <option value="percent">A percentage of the fees</option>
            <option value="fixed">A fixed amount on each invoice</option>
          </SelectField>
          <TextField label={f.kind === "percent" ? "Percentage (1–100)" : "Amount"} type="number" min={0} step="any" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <TextField label="Most it takes off one invoice (optional)" type="number" min={0} step="any" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} />
          <SelectField label="Academic year" value={f.yearId} onChange={(e) => setF({ ...f, yearId: e.target.value, termIds: [] })}>
            {years.data?.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}
          </SelectField>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-fg">{t("Which fees does it cover?")}</legend>
          <p className="text-xs text-fg-subtle">{t("Leave all unticked to cover every fee.")}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">{FEES.map((c) => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={f.covers.includes(c)} onChange={() => setF({ ...f, covers: toggle(f.covers, c) })} /> {t(LABEL[c]!)}</label>)}</div>
        </fieldset>
        {year && year.terms.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-fg">{t("Which terms?")}</legend>
            <p className="text-xs text-fg-subtle">{t("Leave all unticked for every term of the year.")}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">{year.terms.map((tm) => <label key={tm._id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={f.termIds.includes(tm._id)} onChange={() => setF({ ...f, termIds: toggle(f.termIds, tm._id) })} /> {tm.name}</label>)}</div>
          </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Conditions to keep it (optional)" placeholder={t("e.g. Keep an average of 70%")} value={f.conditions} onChange={(e) => setF({ ...f, conditions: e.target.value })} maxLength={400} />
          <TextField label="Review on (optional)" type="date" value={f.reviewDate} onChange={(e) => setF({ ...f, reviewDate: e.target.value })} />
          <Textarea label="Internal notes (optional)" rows={2} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="sm:col-span-2" />
        </div>
        <label className="flex items-start gap-2 text-sm text-fg"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]" checked={f.applyNow} onChange={(e) => setF({ ...f, applyNow: e.target.checked })} /> <span>{t("Also take it off invoices this student already has and hasn't fully paid")}</span></label>
      </div>
    </Modal>
  );
}
