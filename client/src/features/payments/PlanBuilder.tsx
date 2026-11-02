import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { financeApi } from "@/api/financeApi";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { generateRows, rowsProblem, rowsTotal, type PlanRow } from "./schedule";

interface Props {
  invoiceId: string;
  total: number;
  existing?: { amount: number; dueDate: string }[];
  onSaved: () => void;
}

const todayPlus = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA");

/** Lets finance split an invoice into dated instalments: generate an even plan, then adjust any row. */
export function PlanBuilder({ invoiceId, total, existing, onSaved }: Props) {
  const [count, setCount] = useState(existing?.length || 3);
  const [first, setFirst] = useState(existing?.[0]?.dueDate.slice(0, 10) || todayPlus(14));
  const [every, setEvery] = useState(1);
  const [rows, setRows] = useState<PlanRow[]>(() => existing?.length ? existing.map((p) => ({ amount: String(p.amount), dueDate: p.dueDate.slice(0, 10) })) : []);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => { setRows(existing?.length ? existing.map((p) => ({ amount: String(p.amount), dueDate: p.dueDate.slice(0, 10) })) : []); }, [existing]);

  const problem = rows.length ? rowsProblem(rows, total) : null;
  const run = async (fn: () => Promise<unknown>) => {
    setError(undefined); setBusy(true);
    try { await fn(); onSaved(); } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {error && <Alert type="error">{error}</Alert>}
      <div className="grid grid-cols-3 gap-3">
        <SelectField label="Instalments" value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
        </SelectField>
        <TextField label="First due" type="date" value={first} onChange={(e) => setFirst(e.target.value)} />
        <SelectField label="Every" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
          <option value={1}>month</option><option value={2}>2 months</option><option value={3}>3 months</option>
        </SelectField>
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={() => setRows(generateRows(total, count, first, every))} disabled={!first}>
        {rows.length ? "Start again with an even split" : "Create an even split"}
      </Button>

      {rows.length > 0 && (
        <>
          <ul className="space-y-2" aria-label="Instalments">
            {rows.map((r, i) => (
              <li key={i} className="grid grid-cols-2 gap-3">
                <TextField label={`Instalment ${i + 1} amount`} type="number" min="0" step="0.01" value={r.amount} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <TextField label={`Instalment ${i + 1} due`} type="date" value={r.dueDate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} />
              </li>
            ))}
          </ul>
          <p className={problem ? "text-sm text-danger" : "text-sm text-success"} role="status">
            {problem ?? `Adds up to ${formatCurrency(rowsTotal(rows))}, matching the invoice.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => run(() => financeApi.setPlan(invoiceId, rows.map((r) => ({ amount: Number(r.amount), dueDate: r.dueDate }))))} loading={busy} disabled={Boolean(problem)}>
              {existing?.length ? "Update plan" : "Save plan"}
            </Button>
            {existing?.length ? (
              <Button variant="ghost" className="text-danger" loading={busy} onClick={() => { if (window.confirm("Remove this payment plan? The invoice goes back to a single due date.")) void run(() => financeApi.removePlan(invoiceId)); }}>
                Remove plan
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
