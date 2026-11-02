import { useState } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { transportApi } from "@/api/transportApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { EntryStatus } from "@/types/transport";
import { useTransportMutation, useTrip } from "./hooks";

const TONE: Record<EntryStatus, BadgeTone> = { pending: "neutral", boarded: "info", absent: "danger", dropped: "success" };

/** The sheet used on the bus: each child in stop order with one-tap buttons. Families are notified as it's filled in. */
export function TripSheet({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: trip, isLoading, isError, error } = useTrip(id);
  const [busy, setBusy] = useState<string | null>(null);
  const mark = useTransportMutation((v: { student: string; status: string }) => transportApi.mark(id, v.student, v.status));
  const finish = useTransportMutation((force: boolean) => transportApi.complete(id, force));

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !trip) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const morning = trip.direction === "morning";
  const open = trip.status === "in_progress";
  const counts = { done: trip.entries.filter((e) => e.status === (morning ? "boarded" : "dropped")).length, onBoard: trip.entries.filter((e) => e.status === "boarded").length };

  const set = async (student: string, status: string) => {
    setBusy(student + status);
    try { await mark.mutateAsync({ student, status }); } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(null); }
  };
  const end = async () => {
    try {
      await finish.mutateAsync(false);
      toast.success("Trip finished");
    } catch (e) {
      const msg = getErrorMessage(e);
      if (/still marked as on the bus/.test(msg) && window.confirm(`${msg}\n\nFinish the trip anyway?`)) {
        try { await finish.mutateAsync(true); toast.success("Trip finished"); } catch (err) { toast.error(getErrorMessage(err)); }
      } else if (!/still marked as on the bus/.test(msg)) toast.error(msg);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back</button>
        <h2 className="font-display text-2xl font-medium text-fg">{trip.route.name}: {morning ? "morning pick-up" : "afternoon drop-off"}</h2>
        <p className="text-sm text-fg-muted" role="status">
          {open ? (morning ? `${counts.done} of ${trip.entries.length} on the bus` : `${counts.done} of ${trip.entries.length} dropped off, ${counts.onBoard} still on board`) : <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Trip finished</span>}
        </p>
      </div>
      {trip.entries.length === 0 ? <Alert type="info">Nobody has a seat for this trip.</Alert> : (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Children on this trip">
          {trip.entries.map((e) => (
            <li key={e.studentId} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span><span className="block font-medium text-fg">{e.name}</span><span className="block text-sm text-fg-muted">{e.stopName}{e.className ? ` · ${e.className}` : ""}</span></span>
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={TONE[e.status]} dot>{{ pending: "Waiting", boarded: "On the bus", absent: morning ? "Not at stop" : "Not travelling", dropped: "Dropped off" }[e.status]}</Badge>
                {open && (
                  <>
                    {(e.status === "pending" || e.status === "absent") && <Button size="sm" onClick={() => set(e.studentId, "boarded")} loading={busy === e.studentId + "boarded"} aria-label={`${e.name} boarded`}>Boarded</Button>}
                    {e.status === "pending" && <Button size="sm" variant="secondary" onClick={() => set(e.studentId, "absent")} loading={busy === e.studentId + "absent"} aria-label={`${e.name} ${morning ? "not at the stop" : "not travelling"}`}>{morning ? "Not at stop" : "Not travelling"}</Button>}
                    {e.status === "boarded" && !morning && <Button size="sm" onClick={() => set(e.studentId, "dropped")} loading={busy === e.studentId + "dropped"} aria-label={`${e.name} dropped off`}>Dropped off</Button>}
                    {e.status === "boarded" && <Button size="sm" variant="ghost" onClick={() => set(e.studentId, "absent")} aria-label={`Undo ${e.name} boarding`}>Undo</Button>}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul></Card>
      )}
      {open && <Button onClick={end} loading={finish.isPending}>{morning ? "Arrived at school: finish trip" : "Finish trip"}</Button>}
    </div>
  );
}
