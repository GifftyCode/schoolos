import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { payrollApi } from "@/api/payrollApi";
import { formatCurrency, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { PayrollProfile } from "@/types/payroll";
import { usePayrollMutation, useStaffDetail, useStaffPay } from "./hooks";

const firstOfNextMonth = () => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 1)).toISOString().slice(0, 10); };
const n = (v: string) => (v === "" ? 0 : Number(v));

function StaffPayModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading } = useStaffDetail(id);
  const latest = data?.history[0];
  const [pay, setPay] = useState({ effectiveFrom: firstOfNextMonth(), basic: "", housing: "", transport: "", annualRent: "" });
  const [allowances, setAllowances] = useState<{ name: string; amount: string }[]>([]);
  const [profile, setProfile] = useState<PayrollProfile>({});
  const [payErr, setPayErr] = useState<string>();
  const [profErr, setProfErr] = useState<string>();
  const savePay = usePayrollMutation((b: Record<string, unknown>) => payrollApi.setCompensation(id, b));
  const saveProfile = usePayrollMutation((b: PayrollProfile) => payrollApi.setProfile(id, b));

  useEffect(() => {
    if (!data) return;
    setProfile(data.profile ?? {});
    const l = data.history[0];
    if (l) {
      setPay((p) => ({ ...p, basic: String(l.basic), housing: String(l.housing), transport: String(l.transport), annualRent: String(l.annualRent || "") }));
      setAllowances(l.allowances.map((a) => ({ name: a.name, amount: String(a.amount) })));
    }
  }, [data]);

  if (isLoading || !data) return <Modal open onClose={onClose} title="Loading…"><Skeleton className="h-40" /></Modal>;

  const submitPay = async () => {
    setPayErr(undefined);
    if (!(n(pay.basic) > 0)) return setPayErr("Enter the basic salary.");
    if (allowances.some((a) => !a.name.trim() || !(n(a.amount) > 0))) return setPayErr("Each allowance needs a name and an amount.");
    try {
      await savePay.mutateAsync({ effectiveFrom: pay.effectiveFrom, basic: n(pay.basic), housing: n(pay.housing), transport: n(pay.transport), annualRent: n(pay.annualRent), allowances: allowances.map((a) => ({ name: a.name.trim(), amount: n(a.amount) })) });
      toast.success("Pay saved");
    } catch (e) { setPayErr(getErrorMessage(e)); }
  };
  const submitProfile = async () => {
    setProfErr(undefined);
    try { await saveProfile.mutateAsync({ ...profile, accountNumber: profile.accountNumber ?? "" }); toast.success("Details saved"); } catch (e) { setProfErr(getErrorMessage(e)); }
  };
  const p = (k: keyof PayrollProfile) => ({ value: (profile[k] as string) ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setProfile({ ...profile, [k]: e.target.value }) });

  return (
    <Modal open onClose={onClose} title={data.name} description={`${data.staffId}. Monthly figures, in naira.`} maxWidth="max-w-2xl">
      <div className="space-y-8">
        <section aria-labelledby="pay-h" className="space-y-4">
          <h3 id="pay-h" className="font-display text-base font-medium text-fg">Pay</h3>
          {latest && <p className="text-sm text-fg-muted">Current pay has applied since {formatDay(latest.effectiveFrom)}. Saving creates a new record from the date below and keeps the old one.</p>}
          {payErr && <Alert type="error">{payErr}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Applies from" type="date" value={pay.effectiveFrom} onChange={(e) => setPay({ ...pay, effectiveFrom: e.target.value })} hint="The 1st of a month." />
            <TextField label="Basic salary" type="number" min="0" step="0.01" value={pay.basic} onChange={(e) => setPay({ ...pay, basic: e.target.value })} />
            <TextField label="Housing allowance" type="number" min="0" step="0.01" value={pay.housing} onChange={(e) => setPay({ ...pay, housing: e.target.value })} />
            <TextField label="Transport allowance" type="number" min="0" step="0.01" value={pay.transport} onChange={(e) => setPay({ ...pay, transport: e.target.value })} />
            <TextField label="Rent paid per year" type="number" min="0" step="0.01" value={pay.annualRent} onChange={(e) => setPay({ ...pay, annualRent: e.target.value })} hint="For the tax rent relief. Optional." />
          </div>
          <ul className="space-y-2">
            {allowances.map((a, i) => (
              <li key={i} className="grid grid-cols-[1fr_9rem_auto] items-end gap-2">
                <TextField label={`Allowance ${i + 1} name`} value={a.name} onChange={(e) => setAllowances(allowances.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <TextField label={`Allowance ${i + 1} amount`} type="number" min="0" step="0.01" value={a.amount} onChange={(e) => setAllowances(allowances.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <Button variant="ghost" size="icon" aria-label={`Remove allowance ${i + 1}`} onClick={() => setAllowances(allowances.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {allowances.length < 15 && <Button variant="secondary" size="sm" onClick={() => setAllowances([...allowances, { name: "", amount: "" }])}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add an allowance</Button>}
            <Button size="sm" onClick={submitPay} loading={savePay.isPending}>Save pay</Button>
          </div>
          {data.history.length > 1 && (
            <details className="text-sm"><summary className="cursor-pointer text-fg-muted">Earlier pay ({data.history.length - 1})</summary>
              <ul className="mt-2 space-y-1">{data.history.slice(1).map((h) => <li key={h._id} className="text-fg-muted">From {formatDay(h.effectiveFrom)}: basic {formatCurrency(h.basic)}, housing {formatCurrency(h.housing)}, transport {formatCurrency(h.transport)}</li>)}</ul>
            </details>
          )}
        </section>

        <section aria-labelledby="bank-h" className="space-y-4 border-t border-line pt-6">
          <h3 id="bank-h" className="font-display text-base font-medium text-fg">Bank, pension and tax details</h3>
          {profErr && <Alert type="error">{profErr}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Bank" {...p("bankName")} />
            <TextField label="Account number" inputMode="numeric" maxLength={10} {...p("accountNumber")} hint="10 digits." />
            <TextField label="Account name" {...p("accountName")} />
            <TextField label="Pension fund administrator" {...p("pfa")} />
            <TextField label="RSA PIN" {...p("rsaPin")} />
            <TextField label="Tax identification number (TIN)" {...p("tin")} />
          </div>
          <Checkbox label="Contributes to the National Housing Fund" checked={Boolean(profile.nhf)} onCheckedChange={(c) => setProfile({ ...profile, nhf: c === true })} />
          <Button size="sm" onClick={submitProfile} loading={saveProfile.isPending}>Save details</Button>
        </section>
      </div>
    </Modal>
  );
}

export function StaffPayTab() {
  const { data, isLoading, isError, error } = useStaffPay(true);
  const [editing, setEditing] = useState<string | null>(null);
  if (isLoading) return <Skeleton className="h-48" />;
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const missing = (data ?? []).filter((s) => s.monthly === null).length;
  return (
    <div className="space-y-4">
      {missing > 0 && <Alert type="warning">{missing} {missing === 1 ? "person has" : "people have"} no pay set up and will be left out of payroll.</Alert>}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[36rem] text-sm">
          <caption className="sr-only">Staff pay</caption>
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-fg-subtle">
            <th scope="col" className="px-4 py-3 font-medium">Name</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Monthly pay</th>
            <th scope="col" className="px-3 py-3 font-medium">Bank</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {(data ?? []).map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal"><span className="block font-medium text-fg">{s.name}</span><span className="block text-xs text-fg-subtle">{s.staffId}{s.jobTitle ? ` · ${s.jobTitle}` : ""}</span></th>
                <td className="px-3 py-3 text-right">{s.monthly === null ? <Badge tone="warning">Not set</Badge> : formatCurrency(s.monthly)}</td>
                <td className="px-3 py-3">{s.hasBank ? "On file" : <span className="text-fg-subtle">Missing</span>}</td>
                <td className="px-4 py-3 text-right"><Button size="sm" variant="secondary" onClick={() => setEditing(s.id)} aria-label={`Edit pay for ${s.name}`}>Edit</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {editing && <StaffPayModal id={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
