import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { leaveApi } from "@/api/leaveApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useBalance, useLeaveMutation, useLeaveTypes, useRequests } from "./hooks";
import { RequestModal } from "./RequestModal";
import { RequestSummary, StatusBadge } from "./RequestRow";

export function MyLeave() {
  const types = useLeaveTypes();
  const balance = useBalance();
  const requests = useRequests("mine");
  const [open, setOpen] = useState(false);
  const cancel = useLeaveMutation((id: string) => leaveApi.cancel(id));

  const withdraw = async (id: string, what: string) => {
    if (!window.confirm(`Cancel this ${what}?`)) return;
    try { await cancel.mutateAsync(id); toast.success("Cancelled"); } catch (e) { toast.error(getErrorMessage(e)); }
  };

  if (balance.isError) return <Alert type="warning">{getErrorMessage(balance.error)}</Alert>;
  const shown = Object.entries(balance.data?.balances ?? {}).filter(([, b]) => b.entitlement !== null || b.used + b.pending > 0);

  return (
    <div className="space-y-8">
      <section aria-labelledby="bal-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="bal-h" className="font-display text-lg font-medium text-fg">Your leave in {balance.data?.year ?? new Date().getFullYear()}</h2>
          <Button onClick={() => setOpen(true)} disabled={!types.data}><CalendarPlus className="h-4 w-4" aria-hidden="true" /> Request leave</Button>
        </div>
        {balance.isLoading ? <Skeleton className="h-28" /> : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map(([id, b]) => (
              <li key={id}>
                <Card><CardContent className="pt-5">
                  <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">{b.label}</p>
                  <p className="mt-1 font-display text-3xl text-fg">{b.remaining === null ? "No limit" : b.remaining}{" "}<span className="text-sm font-sans text-fg-muted">{b.remaining === null ? "" : b.remaining === 1 ? "day left" : "days left"}</span></p>
                  <p className="mt-1 text-xs text-fg-muted">{b.used} approved{b.pending > 0 ? ` · ${b.pending} awaiting approval` : ""}{b.entitlement !== null ? ` · of ${b.entitlement}` : ""}</p>
                </CardContent></Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="mine-h">
        <h2 id="mine-h" className="mb-3 font-display text-lg font-medium text-fg">Your requests</h2>
        {requests.isLoading ? <Skeleton className="h-24" /> : requests.data && requests.data.items.length > 0 ? (
          <Card className="p-0"><ul className="divide-y divide-line">
            {requests.data.items.map((r) => (
              <li key={r._id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <RequestSummary r={r} />
                <div className="flex flex-col items-end gap-2">
                  <StatusBadge status={r.status} />
                  {(r.status === "pending" || r.status === "approved") && (
                    <Button size="sm" variant="ghost" onClick={() => withdraw(r._id, r.status === "pending" ? "request" : "leave")} aria-label={`Cancel ${r.typeLabel} from ${r.startDate}`}>Cancel</Button>
                  )}
                </div>
              </li>
            ))}
          </ul></Card>
        ) : (
          <EmptyState title="No leave requests yet" description="When you ask for leave it will show here, with whether it was approved." />
        )}
      </section>

      <RequestModal open={open} onClose={() => setOpen(false)} types={types.data ?? []} balances={balance.data?.balances} />
    </div>
  );
}
