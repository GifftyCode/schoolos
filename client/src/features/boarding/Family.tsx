import { useState } from "react";
import { BedDouble, Phone } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { boardingApi } from "@/api/boardingApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { EXEAT_TYPES, SESSION_LABEL, type FamilyChild } from "@/types/boarding";
import { ExeatForm } from "./ExeatForm";
import { useBoardingMutation, useFamily } from "./hooks";

export const EXEAT_TONE: Record<string, BadgeTone> = { pending: "warning", approved: "info", rejected: "danger", cancelled: "neutral", out: "info", returned: "success" };
export const EXEAT_LABEL: Record<string, string> = { pending: "Waiting for a reply", approved: "Approved", rejected: "Declined", cancelled: "Cancelled", out: "Away from school", returned: "Back at school" };
const ROLL_LABEL: Record<string, string> = { present: "Present", absent: "Not found", exeat: "On exeat", pending: "Not checked" };

function Child({ c }: { c: FamilyChild }) {
  const [asking, setAsking] = useState(false);
  const cancel = useBoardingMutation((id: string) => boardingApi.cancelExeat(id));
  const tel = (p: string) => `tel:${p.replace(/\s+/g, "")}`;
  if (!c.boarder) return (
    <section aria-label={c.student.name} className="space-y-2"><h2 className="font-display text-xl font-medium text-fg">{c.student.name}</h2><Alert type="info">{c.student.name.split(" ")[0]} isn&apos;t a boarder, so there&apos;s nothing to show here.</Alert></section>
  );
  return (
    <section aria-label={c.student.name} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-medium text-fg">{c.student.name}</h2><Button onClick={() => setAsking(true)}>Request an exeat</Button></div>
      <Card><CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
        <div><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Where they sleep</p><p className="mt-1 font-medium text-fg">{c.house?.name}</p><p className="text-sm text-fg-muted">{c.room}, bed {c.bed}</p>
          {c.lastRoll && <p className="mt-2 text-sm text-fg-muted">Last roll call ({SESSION_LABEL[c.lastRoll.session]}): <Badge tone={c.lastRoll.status === "absent" ? "danger" : "success"} dot>{ROLL_LABEL[c.lastRoll.status]}</Badge></p>}</div>
        <div className="space-y-1.5 text-sm"><p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Who to call</p>
          {c.houseParents?.map((p) => <p key={p.name} className="text-fg">{p.name}{p.phone && <> <a href={tel(p.phone)} className="inline-flex items-center gap-1 text-accent-strong hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{p.phone}</a></>}</p>)}
          {c.house?.phone && <p className="text-fg-muted">House line: <a href={tel(c.house.phone)} className="text-accent-strong hover:underline">{c.house.phone}</a></p>}</div>
      </CardContent></Card>
      <div className="space-y-2">
        <h3 className="font-display text-base font-medium text-fg">Exeats</h3>
        {(c.exeats?.length ?? 0) === 0 ? <p className="text-sm text-fg-muted">No exeats yet. Ask for one when {c.student.name.split(" ")[0]} needs to leave school.</p> : (
          <Card className="p-0"><ul className="divide-y divide-line" aria-label={`Exeats for ${c.student.name}`}>{c.exeats!.map((e) => (
            <li key={e.id} className="space-y-1 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-fg">{EXEAT_TYPES[e.type]}{e.destination ? ` · ${e.destination}` : ""}</span><Badge tone={e.overdue ? "danger" : EXEAT_TONE[e.status]} dot>{e.overdue ? "Overdue back" : EXEAT_LABEL[e.status]}</Badge></div>
              <p className="text-fg-muted">{formatDateTime(e.leaveAt)} to {formatDateTime(e.returnBy)}</p>
              {e.decisionNote && <p className="text-xs text-fg-subtle">{e.decidedBy}: {e.decisionNote}</p>}
              {e.collectedBy && <p className="text-xs text-fg-subtle">Collected by {e.collectedBy.name}</p>}
              {(e.status === "pending" || e.status === "approved") && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Cancel this exeat?")) void cancel.mutateAsync(e.id).then(() => toast.success("Cancelled")).catch((err) => toast.error(getErrorMessage(err))); }}>Cancel</Button>}
            </li>
          ))}</ul></Card>
        )}
      </div>
      {asking && <ExeatForm student={c.student} onClose={() => setAsking(false)} />}
    </section>
  );
}

export function Family() {
  const { data, isLoading, isError, error } = useFamily();
  if (isLoading) return <Skeleton className="h-56" />;
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (!data || data.length === 0) return <EmptyState icon={BedDouble} headingLevel={2} title="No children linked yet" />;
  return <div className="space-y-10">{data.map((c) => <Child key={c.student.id} c={c} />)}</div>;
}
