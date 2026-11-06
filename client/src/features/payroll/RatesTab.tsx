import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { payrollApi } from "@/api/payrollApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { PayrollSettings } from "@/types/payroll";
import { usePayrollMutation, useSettings } from "./hooks";
import { currencySymbol, getRegion } from "@/lib/region";

interface Draft { bands: { upTo: string; rate: string }[]; pensionEmployeeRate: string; pensionEmployerRate: string; nhfRate: string; rentReliefRate: string; rentReliefCap: string }
const toDraft = (s: PayrollSettings): Draft => ({
  bands: s.bands.map((b) => ({ upTo: b.upTo === null ? "" : String(b.upTo), rate: String(b.rate) })),
  pensionEmployeeRate: String(s.pensionEmployeeRate), pensionEmployerRate: String(s.pensionEmployerRate), nhfRate: String(s.nhfRate), rentReliefRate: String(s.rentReliefRate), rentReliefCap: String(s.rentReliefCap),
});

/** The statutory figures. Anyone in payroll can read them; an administrator saves, which counts as confirming them. */
export function RatesTab({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, isError, error } = useSettings();
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState<string>();
  const save = usePayrollMutation((s: PayrollSettings) => payrollApi.saveSettings(s));
  useEffect(() => { if (data) setD(toDraft(data.settings)); }, [data]);

  if (isLoading || !d) return <Skeleton className="h-64" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;

  const submit = async () => {
    setErr(undefined);
    const bands = d.bands.map((b, i) => ({ upTo: b.upTo === "" ? null : Number(b.upTo), rate: Number(b.rate), i }));
    if (bands.some((b) => Number.isNaN(b.rate) || (b.upTo !== null && Number.isNaN(b.upTo)))) return setErr("Every band needs numbers.");
    try {
      await save.mutateAsync({ bands: bands.map(({ upTo, rate }) => ({ upTo, rate })), pensionEmployeeRate: Number(d.pensionEmployeeRate), pensionEmployerRate: Number(d.pensionEmployerRate), nhfRate: Number(d.nhfRate), rentReliefRate: Number(d.rentReliefRate), rentReliefCap: Number(d.rentReliefCap) });
      toast.success("Rates saved and confirmed");
    } catch (e) { setErr(getErrorMessage(e)); }
  };
  const f = (k: Exclude<keyof Draft, "bands">, label: string, hint?: string) => (
    <TextField label={label} type="number" min="0" step="0.01" disabled={!canEdit} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} hint={hint} />
  );

  return (
    <div className="max-w-3xl space-y-4">
      {!data.confirmed && getRegion().country !== "NG" && (
        <Alert type="warning" title={`These are Nigerian starting figures, not ${getRegion().countryName}'s`}>
          The tax bands, pension and housing-fund rates below follow Nigerian rules. Replace every band and rate with your country&apos;s before running payroll, and set any deduction that doesn&apos;t apply to 0. Payroll will use whatever is saved here, so have your accountant confirm the figures, then {canEdit ? "save them to confirm" : "ask an administrator to save them"}.
        </Alert>
      )}
      {!data.confirmed && getRegion().country === "NG" && <Alert type="warning" title="These rates haven't been confirmed yet">They are starting figures based on Nigerian law as it stood when this was built. Have your accountant check them against current rules, then {canEdit ? "save them here to confirm" : "ask an administrator to confirm them"}. Payroll will use them either way.</Alert>}
      {err && <Alert type="error">{err}</Alert>}
      <Card><CardContent className="space-y-4 pt-6">
        <h2 className="font-display text-base font-medium text-fg">Income tax (PAYE) bands, per year</h2>
        <ul className="space-y-2" aria-label="Tax bands">
          {d.bands.map((b, i) => (
            <li key={i} className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
              <TextField label={`Band ${i + 1} up to (${currencySymbol()} per year)`} type="number" min="0" disabled={!canEdit} value={b.upTo} placeholder={i === d.bands.length - 1 ? "No upper limit" : ""} onChange={(e) => setD({ ...d, bands: d.bands.map((x, j) => (j === i ? { ...x, upTo: e.target.value } : x)) })} />
              <TextField label={`Band ${i + 1} rate (%)`} type="number" min="0" max="100" step="0.1" disabled={!canEdit} value={b.rate} onChange={(e) => setD({ ...d, bands: d.bands.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)) })} />
              {canEdit && d.bands.length > 1 && <Button variant="ghost" size="icon" aria-label={`Remove band ${i + 1}`} onClick={() => setD({ ...d, bands: d.bands.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>}
            </li>
          ))}
        </ul>
        {canEdit && <Button variant="secondary" size="sm" onClick={() => setD({ ...d, bands: [...d.bands.slice(0, -1), { upTo: "", rate: "0" }, d.bands[d.bands.length - 1]!] })}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a band</Button>}
        <p className="text-xs text-fg-subtle">Each band ends where the next begins. The last band has no upper limit.</p>
      </CardContent></Card>
      <Card><CardContent className="space-y-4 pt-6">
        <h2 className="font-display text-base font-medium text-fg">Contributions and reliefs</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {f("pensionEmployeeRate", "Employee pension (%)", "Of basic + housing + transport.")}
          {f("pensionEmployerRate", "Employer pension (%)")}
          {f("nhfRate", "National Housing Fund (%)", "Of basic, for staff who contribute.")}
          {f("rentReliefRate", "Rent relief (%)", "Of rent paid, deducted before tax.")}
          {f("rentReliefCap", `Rent relief limit (${currencySymbol()} per year)`)}
        </div>
      </CardContent></Card>
      {canEdit && <Button onClick={submit} loading={save.isPending}>{data.confirmed ? "Save rates" : "Save and confirm rates"}</Button>}
    </div>
  );
}
