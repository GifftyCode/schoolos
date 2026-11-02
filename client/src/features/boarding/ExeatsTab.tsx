import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { boardingApi } from "@/api/boardingApi";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { EXEAT_TYPES, type Exeat } from "@/types/boarding";
import { EXEAT_LABEL, EXEAT_TONE } from "./Family";
import { useBoardingMutation, useExeats } from "./hooks";

function SignOutModal({ exeat, onClose }: { exeat: Exeat; onClose: () => void }) {
  const [f, setF] = useState({ name: "", relationship: "", phone: "" });
  const [unlisted, setUnlisted] = useState<string>();
  const [err, setErr] = useState<string>();
  const out = useBoardingMutation((confirm: boolean) => boardingApi.signOut(exeat.id, { name: f.name.trim(), relationship: f.relationship || undefined, phone: f.phone || undefined, confirmUnlisted: confirm || undefined }));
  const submit = async (confirm = false) => {
    setErr(undefined);
    if (f.name.trim().length < 2) return setErr("Who is collecting them?");
    try { await out.mutateAsync(confirm); toast.success(`${exeat.student.name} signed out`); onClose(); }
    catch (e) { const m = getErrorMessage(e); if (/isn't one of this child's guardians/.test(m)) setUnlisted(m); else setErr(m); }
  };
  return (
    <Modal open onClose={onClose} title={`Sign out ${exeat.student.name}`} description="Check who is collecting them. The family is told." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>{unlisted ? <Button onClick={() => submit(true)} loading={out.isPending}>I've checked: sign out anyway</Button> : <Button onClick={() => submit(false)} loading={out.isPending}>Sign out</Button>}</>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        {unlisted && <Alert type="warning" title="Not on the list">{unlisted}</Alert>}
        <TextField label="Collected by" required value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setUnlisted(undefined); }} placeholder="Full name" />
        <div className="grid gap-4 sm:grid-cols-2"><TextField label="Relationship" value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} /><TextField label="Phone" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

export function ExeatsTab({ houses }: { houses: { id: string; name: string }[] }) {
  const [status, setStatus] = useState("pending");
  const [house, setHouse] = useState("");
  const { data, isLoading, isError, error } = useExeats(status, house);
  const [signing, setSigning] = useState<Exeat | null>(null);
  const decide = useBoardingMutation((v: { id: string; decision: "approve" | "reject"; note?: string }) => boardingApi.decide(v.id, { decision: v.decision, note: v.note }));
  const back = useBoardingMutation((id: string) => boardingApi.signIn(id));
  const cancel = useBoardingMutation((id: string) => boardingApi.cancelExeat(id));
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); } };
  const reject = (e: Exeat) => { const note = window.prompt(`Why is ${e.student.name}'s exeat being declined? The family will see this.`); if (note && note.trim()) void act(() => decide.mutateAsync({ id: e.id, decision: "reject", note: note.trim() }), "Declined"); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-52"><SelectField label="Show" value={status} onChange={(e) => setStatus(e.target.value)}><option value="pending">Waiting for a reply</option><option value="approved">Approved, not yet gone</option><option value="out">Away from school</option><option value="overdue">Overdue back</option><option value="returned">Back</option><option value="">Everything</option></SelectField></div>
        {houses.length > 1 && <div className="w-52"><SelectField label="House" value={house} onChange={(e) => setHouse(e.target.value)}><option value="">All my houses</option>{houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</SelectField></div>}
      </div>
      {isLoading ? <Skeleton className="h-32" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Exeats">{data.map((e) => (
          <li key={e.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><span><span className="block font-medium text-fg">{e.student.name} <span className="text-xs font-normal text-fg-subtle">{e.house.name}</span></span><span className="block text-sm text-fg-muted">{EXEAT_TYPES[e.type]}{e.destination ? ` to ${e.destination}` : ""} · {formatDateTime(e.leaveAt)} to {formatDateTime(e.returnBy)}</span>{e.reason && <span className="block text-xs text-fg-subtle">&ldquo;{e.reason}&rdquo; · asked by {e.requestedBy}</span>}</span><Badge tone={e.overdue ? "danger" : EXEAT_TONE[e.status]} dot>{e.overdue ? "Overdue back" : EXEAT_LABEL[e.status]}</Badge></div>
            {e.collectedBy && <p className="text-xs text-fg-subtle">Collected by {e.collectedBy.name}{e.collectedBy.relationship ? ` (${e.collectedBy.relationship})` : ""}{e.collectedBy.onList ? "" : " · not on the authorised list"}</p>}
            <div className="flex flex-wrap gap-2">
              {e.status === "pending" && <><Button size="sm" onClick={() => act(() => decide.mutateAsync({ id: e.id, decision: "approve" }), "Approved")} aria-label={`Approve ${e.student.name}'s exeat`}>Approve</Button><Button size="sm" variant="secondary" onClick={() => reject(e)} aria-label={`Decline ${e.student.name}'s exeat`}>Decline</Button></>}
              {e.status === "approved" && <Button size="sm" onClick={() => setSigning(e)} aria-label={`Sign out ${e.student.name}`}>Sign out</Button>}
              {e.status === "out" && <Button size="sm" onClick={() => act(() => back.mutateAsync(e.id), "Signed back in")} aria-label={`Sign in ${e.student.name}`}>Sign back in</Button>}
              {(e.status === "pending" || e.status === "approved") && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Cancel this exeat?")) void act(() => cancel.mutateAsync(e.id), "Cancelled"); }} aria-label={`Cancel ${e.student.name}'s exeat`}>Cancel</Button>}
            </div>
          </li>
        ))}</ul></Card>
      ) : <EmptyState headingLevel={2} title={status === "pending" ? "No requests waiting" : "Nothing here"} />}
      {signing && <SignOutModal exeat={signing} onClose={() => setSigning(null)} />}
    </div>
  );
}
