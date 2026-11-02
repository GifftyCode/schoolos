import { useState } from "react";
import { Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { payrollApi } from "@/api/payrollApi";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { STATUS_LABEL, lastMonth, monthLabel } from "./format";
import { usePayrollMutation, useRuns } from "./hooks";

export const RUN_TONE: Record<string, BadgeTone> = { draft: "warning", approved: "info", paid: "success" };

export function RunsTab({ canPrepare, onOpen }: { canPrepare: boolean; onOpen: (id: string) => void }) {
  const { data, isLoading, isError, error } = useRuns();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(lastMonth());
  const [err, setErr] = useState<string>();
  const create = usePayrollMutation((p: string) => payrollApi.create(p));

  const start = async () => {
    setErr(undefined);
    try {
      const run = await create.mutateAsync(period);
      toast.success(`Payroll for ${monthLabel(period)} started`);
      setOpen(false);
      onOpen(run._id);
    } catch (e) { setErr(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-4">
      {canPrepare && <div className="flex justify-end"><Button onClick={() => { setErr(undefined); setOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> Start a payroll</Button></div>}
      {isLoading ? <Skeleton className="h-40" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Payroll runs">
          {data.map((r) => (
            <li key={r._id}>
              <button type="button" onClick={() => onOpen(r._id)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-sunken">
                <span>
                  <span className="block font-medium text-fg">{monthLabel(r.period)}</span>
                  <span className="block text-xs text-fg-subtle">{r.totals?.headcount ?? 0} people</span>
                </span>
                <span className="flex items-center gap-4">
                  <span className="text-right"><span className="block text-sm font-medium text-fg">{formatCurrency(r.totals?.net ?? 0)}</span><span className="block text-xs text-fg-subtle">net pay</span></span>
                  <Badge tone={RUN_TONE[r.status]} dot>{STATUS_LABEL[r.status]}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul></Card>
      ) : <EmptyState title="No payroll yet" description={canPrepare ? "Set up everyone's pay under Staff pay, then start your first payroll." : "Payrolls will appear here once they're started."} />}

      <Modal open={open} onClose={() => setOpen(false)} title="Start a payroll" description="Everyone with pay set up is included, with their leave and rates applied."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={start} loading={create.isPending}>Start</Button></>}>
        <div className="space-y-4">
          {err && <Alert type="error">{err}</Alert>}
          <TextField label="Month" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} hint="You can review and adjust everything before it's approved." />
        </div>
      </Modal>
    </div>
  );
}
