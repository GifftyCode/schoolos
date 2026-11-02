import { useState } from "react";
import { Check, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { leaveApi } from "@/api/leaveApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { LeaveRequestItem, LeaveStatus } from "@/types/leave";
import { useLeaveMutation, useRequests } from "./hooks";
import { RequestSummary, StatusBadge } from "./RequestRow";

function Pending({ r }: { r: LeaveRequestItem }) {
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const decide = useLeaveMutation((body: { decision: "approve" | "reject"; note?: string }) => leaveApi.decide(r._id, body));

  const run = async (decision: "approve" | "reject") => {
    setError(undefined);
    if (decision === "reject" && !note.trim()) return setError("Tell them why, so they know what to do next");
    try {
      await decide.mutateAsync({ decision, note: note.trim() || undefined });
      toast.success(decision === "approve" ? "Leave approved" : "Leave declined");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-3">
      {error && <Alert type="error">{error}</Alert>}
      {declining && <TextField label="Reason for declining" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Exams that week" />}
      <div className="flex flex-wrap gap-2">
        {!declining ? (
          <>
            <Button size="sm" onClick={() => run("approve")} loading={decide.isPending} aria-label={`Approve ${r.staff?.name}'s ${r.typeLabel}`}><Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve</Button>
            <Button size="sm" variant="secondary" onClick={() => setDeclining(true)} aria-label={`Decline ${r.staff?.name}'s ${r.typeLabel}`}><X className="h-3.5 w-3.5" aria-hidden="true" /> Decline</Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" onClick={() => run("reject")} loading={decide.isPending}>Decline request</Button>
            <Button size="sm" variant="ghost" onClick={() => { setDeclining(false); setError(undefined); }}>Back</Button>
          </>
        )}
      </div>
    </div>
  );
}

export function Approvals() {
  const [filter, setFilter] = useState<LeaveStatus | "all">("pending");
  const { data, isLoading, isError, error } = useRequests("all", filter === "all" ? undefined : filter);
  const cancel = useLeaveMutation((id: string) => leaveApi.cancel(id, "Cancelled by HR"));

  const revoke = async (r: LeaveRequestItem) => {
    if (!window.confirm(`Cancel ${r.staff?.name}'s approved leave? They'll be told.`)) return;
    try { await cancel.mutateAsync(r._id); toast.success("Leave cancelled"); } catch (e) { toast.error(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="max-w-56">
        <SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value as LeaveStatus | "all")}>
          <option value="pending">Awaiting decision</option>
          <option value="approved">Approved</option>
          <option value="rejected">Declined</option>
          <option value="cancelled">Cancelled</option>
          <option value="all">Everything</option>
        </SelectField>
      </div>
      {isLoading ? <Skeleton className="h-32" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.items.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line">
          {data.items.map((r) => (
            <li key={r._id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <RequestSummary r={r} showStaff />
                <StatusBadge status={r.status} />
              </div>
              {r.status === "pending" && (r.mine ? <p className="text-xs text-fg-subtle">This is your own request. Someone else needs to decide it.</p> : <Pending r={r} />)}
              {r.status === "approved" && !r.mine && <Button size="sm" variant="ghost" className="text-danger" onClick={() => revoke(r)}>Cancel this leave</Button>}
            </li>
          ))}
        </ul></Card>
      ) : (
        <EmptyState title={filter === "pending" ? "Nothing waiting for you" : "Nothing here"} description={filter === "pending" ? "New leave requests will appear here and in your notifications." : undefined} />
      )}
    </div>
  );
}
