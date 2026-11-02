import { useState } from "react";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { FormModal } from "@/components/FormModal";
import { privacyApi } from "@/api/privacyApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ErasureRequest } from "@/types/privacy";
import { useErasureRequests, usePeople, usePrivacyMutation } from "./hooks";
import { STATUS } from "./MyData";

const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Row({ r }: { r: ErasureRequest }) {
  const [declining, setDeclining] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const decide = usePrivacyMutation((b: { decision: "approve" | "decline"; note?: string }) => privacyApi.decide(r.id, b));
  const blocked = (r.blockers ?? []).length > 0;
  return (
    <li className="rounded-card border border-line bg-surface p-4 text-sm shadow-soft">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">{r.subjectName}</span><span className="text-fg-subtle">{label(r.subjectRole)}</span>
        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
      </div>
      <p className="mt-1 text-fg-muted">Asked by {r.requestedByName} on {formatDateTime(r.createdAt)}{r.reason ? `: "${r.reason}"` : ""}</p>
      {r.status === "pending" && blocked && (
        <Alert type="warning" className="mt-3"><p className="font-medium">Can&apos;t be erased yet:</p><ul className="list-disc pl-5">{r.blockers!.map((b) => <li key={b}>{b}</li>)}</ul></Alert>
      )}
      {r.status === "pending" && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" disabled={blocked} onClick={() => setConfirming(true)} aria-label={`Erase ${r.subjectName}`}>Erase</Button>
          <Button size="sm" variant="secondary" onClick={() => setDeclining(true)} aria-label={`Decline ${r.subjectName}'s request`}>Decline</Button>
        </div>
      )}
      {r.decisionNote && <p className="mt-2 text-fg-muted">{r.decidedByName}: {r.decisionNote}</p>}
      {r.outcome && (
        <details className="mt-2"><summary className="cursor-pointer text-fg-muted">What was erased and kept</summary>
          <p className="mt-2 font-medium text-fg">Erased</p><ul className="list-disc pl-5 text-fg-muted">{r.outcome.erased.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="mt-2 font-medium text-fg">Kept</p><ul className="list-disc pl-5 text-fg-muted">{r.outcome.kept.map((k) => <li key={k.what}>{k.what}: {k.why}</li>)}</ul>
        </details>
      )}
      {confirming && (
        <FormModal title={`Erase ${r.subjectName}?`} description="This can't be undone. Their name and contact details are replaced, their account is closed for good, and uploaded documents are deleted. Fee, results and health records are kept without a name." fields={[]} submitLabel="Erase for good" success="Personal details erased" onSubmit={() => decide.mutateAsync({ decision: "approve" })} onClose={() => setConfirming(false)} />
      )}
      {declining && (
        <FormModal title={`Decline ${r.subjectName}'s request`} description="They will see your reason." fields={[{ name: "note", label: "Reason", type: "textarea", required: true }]} submitLabel="Decline request" success="Request declined" onSubmit={(v) => decide.mutateAsync({ decision: "decline", note: v.note })} onClose={() => setDeclining(false)} />
      )}
    </li>
  );
}

function Finder() {
  const [q, setQ] = useState("");
  const people = usePeople(q);
  const ask = usePrivacyMutation((id: string) => privacyApi.ask(id, "Opened by the school office"));
  return (
    <Card><CardContent className="space-y-3">
      <h2 className="font-display text-lg font-medium text-fg">Find someone</h2>
      <TextField label="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} hint="Download their data, or open an erasure request for them." />
      {(people.data ?? []).length > 0 && (
        <ul className="divide-y divide-line">
          {people.data!.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium text-fg">{p.name}</span> <span className="text-fg-subtle">{label(p.role)} · {p.email}</span></span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" aria-label={`Download ${p.name}'s data`} onClick={() => void privacyApi.download(p.id).catch((e) => toast.error(getErrorMessage(e)))}><Download className="h-4 w-4" aria-hidden="true" /> Data</Button>
                <Button size="sm" variant="ghost" aria-label={`Open an erasure request for ${p.name}`} onClick={() => ask.mutate(p.id, { onSuccess: () => toast.success("Request opened"), onError: (e) => toast.error(getErrorMessage(e)) })}>Open erasure request</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && people.data?.length === 0 && !people.isLoading && <p className="text-sm text-fg-muted">Nobody found.</p>}
    </CardContent></Card>
  );
}

export function Requests() {
  const q = useErasureRequests();
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError) return <Alert type="error">{getErrorMessage(q.error)}</Alert>;
  const items = q.data?.requests ?? [];
  return (
    <div className="space-y-6">
      <Alert type="info">Erasing someone removes their identity but keeps the records the school must keep by law. Enrolled students, current staff, unpaid fees and library books still out block an erasure until they&apos;re sorted. Another administrator must approve an administrator&apos;s own request.</Alert>
      <section aria-label="Erasure requests" className="space-y-3">
        <h2 className="font-display text-lg font-medium text-fg">Erasure requests</h2>
        {items.length === 0 ? <EmptyState title="No requests" description="Nobody has asked for their data to be erased." /> : <ul className="space-y-3">{items.map((r) => <Row key={r.id} r={r} />)}</ul>}
      </section>
      <Finder />
    </div>
  );
}
