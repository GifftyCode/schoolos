import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { inventoryApi } from "@/api/inventoryApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { RequisitionItem } from "@/types/inventory";
import { useInventoryMutation, useRequisitions } from "./hooks";

export const REQ_TONE: Record<string, BadgeTone> = { pending: "warning", issued: "success", rejected: "danger", cancelled: "neutral" };
export const REQ_LABEL: Record<string, string> = { pending: "Waiting", issued: "Given out", rejected: "Declined", cancelled: "Cancelled" };

function IssueModal({ r, onClose }: { r: RequisitionItem; onClose: () => void }) {
  const [q, setQ] = useState<Record<string, string>>(() => Object.fromEntries(r.items.map((l) => [l.itemId, String(l.quantity)])));
  const [err, setErr] = useState<string>();
  const decide = useInventoryMutation((b: Parameters<typeof inventoryApi.decide>[1]) => inventoryApi.decide(r.id, b));
  const [note, setNote] = useState("");
  const submit = async () => {
    setErr(undefined);
    try { await decide.mutateAsync({ decision: "issue", quantities: Object.fromEntries(Object.entries(q).map(([k, v]) => [k, Number(v || 0)])), note: note || undefined }); toast.success("Given out"); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`Give out to ${r.requester}`} description="Reduce any amount you can't supply in full." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={decide.isPending}>Give out</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        {r.items.map((l) => <TextField key={l.itemId} label={`${l.name} (asked for ${l.quantity} ${l.unit})`} type="number" min="0" max={l.quantity} step="any" value={q[l.itemId] ?? ""} onChange={(e) => setQ({ ...q, [l.itemId]: e.target.value })} />)}
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="More chalk next week" />
      </div>
    </Modal>
  );
}

/** The queue of supply requests, for the stores. */
export function RequestsTab() {
  const [status, setStatus] = useState("pending");
  const { data, isLoading, isError, error } = useRequisitions("all", status || undefined);
  const [issuing, setIssuing] = useState<RequisitionItem | null>(null);
  const decide = useInventoryMutation((v: { id: string; note: string }) => inventoryApi.decide(v.id, { decision: "reject", note: v.note }));
  const decline = async (r: RequisitionItem) => {
    const note = window.prompt(`Why is ${r.requester}'s request being declined?`);
    if (note && note.trim()) { try { await decide.mutateAsync({ id: r.id, note: note.trim() }); toast.success("Declined"); } catch (e) { toast.error(getErrorMessage(e)); } }
  };
  return (
    <div className="space-y-4">
      <div className="w-52"><SelectField label="Show" value={status} onChange={(e) => setStatus(e.target.value)}><option value="pending">Waiting</option><option value="issued">Given out</option><option value="rejected">Declined</option><option value="">Everything</option></SelectField></div>
      {isLoading ? <Skeleton className="h-32" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.items.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Supply requests">{data.items.map((r) => (
          <li key={r.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><span><span className="block font-medium text-fg">{r.requester}</span><span className="block text-xs text-fg-subtle">{formatDateTime(r.createdAt)}{r.purpose ? ` · ${r.purpose}` : ""}</span></span><Badge tone={REQ_TONE[r.status]} dot>{REQ_LABEL[r.status]}</Badge></div>
            <ul className="text-sm text-fg-muted">{r.items.map((l) => <li key={l.itemId}>{l.quantity} {l.unit} {l.name}{r.status === "issued" && l.issued < l.quantity ? ` (gave ${l.issued})` : ""}</li>)}</ul>
            {r.note && <p className="text-xs text-fg-subtle">{r.decidedBy}: {r.note}</p>}
            {r.status === "pending" && <div className="flex gap-2"><Button size="sm" onClick={() => setIssuing(r)} aria-label={`Give out ${r.requester}'s request`}>Give out</Button><Button size="sm" variant="ghost" onClick={() => decline(r)} aria-label={`Decline ${r.requester}'s request`}>Decline</Button></div>}
          </li>
        ))}</ul></Card>
      ) : <EmptyState headingLevel={2} title={status === "pending" ? "No requests waiting" : "Nothing here"} />}
      {issuing && <IssueModal r={issuing} onClose={() => setIssuing(null)} />}
    </div>
  );
}
