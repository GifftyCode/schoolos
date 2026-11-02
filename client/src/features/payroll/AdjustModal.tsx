import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { payrollApi } from "@/api/payrollApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { PayrollLine } from "@/types/payroll";
import { usePayrollMutation } from "./hooks";

interface Row { label: string; kind: "earn" | "deduct"; amount: string }

/** One-off additions (bonus, marking fees) and deductions (advance repayments) for one person this month. */
export function AdjustModal({ runId, line, onClose }: { runId: string; line: PayrollLine | null; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string>();
  const save = usePayrollMutation((adj: { label: string; amount: number }[]) => payrollApi.adjust(runId, line!.staff, adj));

  useEffect(() => {
    setRows((line?.adjustments ?? []).map((a) => ({ label: a.label, kind: a.amount > 0 ? "earn" : "deduct", amount: String(Math.abs(a.amount)) })));
    setError(undefined);
  }, [line]);
  if (!line) return null;

  const submit = async () => {
    setError(undefined);
    const adjustments = [];
    for (const r of rows) {
      const n = Number(r.amount);
      if (!r.label.trim()) return setError("Say what each one is for.");
      if (!(n > 0)) return setError("Each amount must be more than zero.");
      adjustments.push({ label: r.label.trim(), amount: r.kind === "earn" ? n : -n });
    }
    try { await save.mutateAsync(adjustments); onClose(); } catch (e) { setError(getErrorMessage(e)); }
  };
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Modal open onClose={onClose} title={`Adjustments for ${line.name}`} description="One-off amounts for this month only. Earnings are taxed; deductions come off after tax."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>Save</Button></>}>
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        {rows.length === 0 && <p className="text-sm text-fg-muted">No adjustments yet.</p>}
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <li key={i} className="grid grid-cols-[1fr_7.5rem_7rem_auto] items-end gap-2">
              <TextField label={`Adjustment ${i + 1} label`} value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="e.g. Exam marking" />
              <SelectField label={`Adjustment ${i + 1} type`} value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Row["kind"] })}>
                <option value="earn">Adds</option><option value="deduct">Takes off</option>
              </SelectField>
              <TextField label={`Adjustment ${i + 1} amount`} type="number" min="0" step="0.01" value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} />
              <Button variant="ghost" size="icon" aria-label={`Remove adjustment ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
            </li>
          ))}
        </ul>
        {rows.length < 10 && <Button variant="secondary" size="sm" onClick={() => setRows([...rows, { label: "", kind: "earn", amount: "" }])}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add an adjustment</Button>}
      </div>
    </Modal>
  );
}
