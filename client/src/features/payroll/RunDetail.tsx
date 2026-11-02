import { useState } from "react";
import { ArrowLeft, CheckCircle2, Download, FileText, RefreshCw, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { payrollApi } from "@/api/payrollApi";
import { downloadFile } from "@/lib/download";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { PayrollLine } from "@/types/payroll";
import { AdjustModal } from "./AdjustModal";
import { STATUS_LABEL, monthLabel } from "./format";
import { usePayrollMutation, useRun } from "./hooks";
import { RUN_TONE } from "./RunsTab";

interface Props { id: string; onBack: () => void; canPrepare: boolean; canApprove: boolean; canPay: boolean }

const Stat = ({ label, value }: { label: string; value: string }) => (
  <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{label}</p><p className="mt-1 font-display text-2xl text-fg">{value}</p></CardContent></Card>
);

export function RunDetail({ id, onBack, canPrepare, canApprove, canPay }: Props) {
  const { data: run, isLoading, isError, error } = useRun(id);
  const [adjusting, setAdjusting] = useState<PayrollLine | null>(null);
  const [paying, setPaying] = useState(false);
  const [ref, setRef] = useState("");
  const [paidOn, setPaidOn] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [err, setErr] = useState<string>();
  const recalc = usePayrollMutation(() => payrollApi.recalculate(id));
  const approve = usePayrollMutation(() => payrollApi.approve(id));
  const remove = usePayrollMutation(() => payrollApi.remove(id));
  const markPaid = usePayrollMutation((b: { reference?: string; paidAt?: string }) => payrollApi.markPaid(id, b));

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !run) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const lines = run.lines ?? [];
  const missingBank = lines.filter((l) => !l.hasBank).length;
  const locked = run.status !== "draft";

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); }
  };
  const doApprove = () => {
    if (!window.confirm(`Approve the ${monthLabel(run.period)} payroll for ${run.totals.headcount} people, net ${formatCurrency(run.totals.net)}? It will be locked and everyone will be told their payslip is ready.`)) return;
    void act(() => approve.mutateAsync(undefined), "Payroll approved");
  };
  const doPay = async () => {
    setErr(undefined);
    try { await markPaid.mutateAsync({ reference: ref.trim() || undefined, paidAt: paidOn }); setPaying(false); toast.success("Marked as paid"); } catch (e) { setErr(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All payrolls</button>
          <h2 className="font-display text-2xl font-medium text-fg">{monthLabel(run.period)}</h2>
          <div className="mt-1 flex items-center gap-2"><Badge tone={RUN_TONE[run.status]} dot>{STATUS_LABEL[run.status]}</Badge>{run.paymentReference && <span className="text-xs text-fg-subtle">Ref {run.paymentReference}</span>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {run.status === "draft" && canPrepare && (
            <>
              <Button variant="secondary" onClick={() => act(() => recalc.mutateAsync(undefined), "Recalculated")} loading={recalc.isPending}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Recalculate</Button>
              <Button variant="ghost" className="text-danger" onClick={() => { if (window.confirm("Delete this draft payroll?")) void act(async () => { await remove.mutateAsync(undefined); onBack(); }, "Draft deleted"); }}><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete</Button>
            </>
          )}
          {run.status === "draft" && canApprove && <Button onClick={doApprove} loading={approve.isPending}><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve</Button>}
          {run.status === "approved" && canPay && <Button onClick={() => { setErr(undefined); setPaying(true); }}>Mark as paid</Button>}
          {locked && <Button variant="secondary" onClick={() => act(() => downloadFile(`/payroll/runs/${id}/bank.csv`, undefined, `Salary-schedule_${run.period}.csv`), "Downloaded")}><Download className="h-4 w-4" aria-hidden="true" /> Bank schedule</Button>}
        </div>
      </div>

      {run.skipped.length > 0 && <Alert type="warning" title="Not included, no pay set up yet">{run.skipped.map((s) => s.name).join(", ")}</Alert>}
      {missingBank > 0 && <Alert type="warning">{missingBank} {missingBank === 1 ? "person has" : "people have"} no bank account on file, so they would be missing from the bank schedule.</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Gross pay" value={formatCurrency(run.totals.gross)} />
        <Stat label="Deductions" value={formatCurrency(run.totals.deductions)} />
        <Stat label="Net pay" value={formatCurrency(run.totals.net)} />
        <Stat label="Employer pension" value={formatCurrency(run.totals.employerPension)} />
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="sr-only">Pay for {monthLabel(run.period)}</caption>
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-fg-subtle">
            <th scope="col" className="px-4 py-3 font-medium">Name</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Gross</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Pension</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">PAYE</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Other</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Net</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.staff} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="block font-medium text-fg">{l.name}</span>
                  <span className="block text-xs text-fg-subtle">{l.staffId}{l.jobTitle ? ` · ${l.jobTitle}` : ""}{!l.hasBank && <span className="text-warning"> · no bank account</span>}</span>
                </th>
                <td className="px-3 py-3 text-right">{formatCurrency(l.gross)}{l.extraEarnings > 0 && <span className="block text-xs text-fg-subtle">incl. {formatCurrency(l.extraEarnings)} extra</span>}</td>
                <td className="px-3 py-3 text-right">{formatCurrency(l.pension + l.nhf)}</td>
                <td className="px-3 py-3 text-right">{formatCurrency(l.paye)}</td>
                <td className="px-3 py-3 text-right">{formatCurrency(l.unpaidLeave + l.otherDeductions)}{l.unpaidDays > 0 && <span className="block text-xs text-fg-subtle">{l.unpaidDays} unpaid day{l.unpaidDays === 1 ? "" : "s"}</span>}</td>
                <td className={`px-3 py-3 text-right font-medium ${l.net < 0 ? "text-danger" : "text-fg"}`}>{formatCurrency(l.net)}</td>
                <td className="px-4 py-3 text-right">
                  <span className="flex justify-end gap-1">
                    {!locked && canPrepare && <Button size="sm" variant="secondary" onClick={() => setAdjusting(l)} aria-label={`Adjust pay for ${l.name}`}>Adjust{l.adjustments.length > 0 ? ` (${l.adjustments.length})` : ""}</Button>}
                    {locked && <Button size="sm" variant="ghost" aria-label={`Download payslip for ${l.name}`} onClick={() => act(() => downloadFile(`/payroll/runs/${id}/payslips/${l.staff}.pdf`, undefined, `Payslip_${l.staffId}_${run.period}.pdf`), "Downloaded")}><FileText className="h-4 w-4" aria-hidden="true" /> Payslip</Button>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {adjusting && <AdjustModal runId={id} line={adjusting} onClose={() => setAdjusting(null)} />}
      <Modal open={paying} onClose={() => setPaying(false)} title="Mark as paid" description={`Confirm that the ${monthLabel(run.period)} salaries have been paid out.`}
        footer={<><Button variant="secondary" onClick={() => setPaying(false)}>Cancel</Button><Button onClick={doPay} loading={markPaid.isPending}>Mark as paid</Button></>}>
        <div className="space-y-4">
          {err && <Alert type="error">{err}</Alert>}
          <TextField label="Date paid" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          <TextField label="Bank batch reference (optional)" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
