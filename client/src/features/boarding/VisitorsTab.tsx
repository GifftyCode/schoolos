import { useState } from "react";
import { Plus } from "lucide-react";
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
import { useBoardingMutation, useHouse, useVisitors } from "./hooks";

function SignIn({ house, onClose }: { house: string; onClose: () => void }) {
  const detail = useHouse(house);
  const [f, setF] = useState({ studentId: "", visitorName: "", relationship: "", phone: "" });
  const [unlisted, setUnlisted] = useState<string>();
  const [err, setErr] = useState<string>();
  const add = useBoardingMutation((confirm: boolean) => boardingApi.addVisitor(house, { ...f, confirmUnlisted: confirm || undefined }));
  const kids = detail.data?.rooms.flatMap((r) => r.occupants.map((o) => o.student)) ?? [];
  const submit = async (confirm = false) => {
    setErr(undefined);
    if (!f.studentId) return setErr("Choose who is being visited.");
    if (f.visitorName.trim().length < 2) return setErr("Who is visiting?");
    try { await add.mutateAsync(confirm); toast.success("Visitor signed in"); onClose(); }
    catch (e) { const m = getErrorMessage(e); if (/isn't one of this child's guardians/.test(m)) setUnlisted(m); else setErr(m); }
  };
  return (
    <Modal open onClose={onClose} title="Sign in a visitor" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>{unlisted ? <Button onClick={() => submit(true)} loading={add.isPending}>I've checked: let them in</Button> : <Button onClick={() => submit(false)} loading={add.isPending}>Sign in</Button>}</>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        {unlisted && <Alert type="warning" title="Not on the list">{unlisted} The family will be told.</Alert>}
        <SelectField label="Visiting" value={f.studentId} onChange={(e) => setF({ ...f, studentId: e.target.value })}><option value="">Choose a boarder…</option>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</SelectField>
        <TextField label="Visitor's name" required value={f.visitorName} onChange={(e) => { setF({ ...f, visitorName: e.target.value }); setUnlisted(undefined); }} />
        <div className="grid gap-4 sm:grid-cols-2"><TextField label="Relationship" value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} /><TextField label="Phone" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

export function VisitorsTab({ houses }: { houses: { id: string; name: string }[] }) {
  const [picked, setHouse] = useState("");
  const house = picked || houses[0]?.id || ""; // the list may still be loading when this first renders
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error } = useVisitors(house || null);
  const leave = useBoardingMutation((id: string) => boardingApi.visitorLeaves(id));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {houses.length > 1 ? <div className="w-52"><SelectField label="House" value={house} onChange={(e) => setHouse(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</SelectField></div> : <span />}
        <Button onClick={() => setAdding(true)} disabled={!house}><Plus className="h-4 w-4" aria-hidden="true" /> Sign in a visitor</Button>
      </div>
      {isLoading ? <Skeleton className="h-32" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Visitors">{data.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span><span className="block font-medium text-fg">{v.visitorName}{v.relationship ? ` (${v.relationship})` : ""}{!v.onList && <Badge tone="warning" className="ml-2">Not on list</Badge>}</span><span className="block text-fg-muted">Visiting {v.student.name} · in {formatDateTime(v.arrivedAt)}{v.leftAt ? ` · out ${formatDateTime(v.leftAt)}` : ""}</span></span>
            {!v.leftAt && <Button size="sm" variant="secondary" onClick={() => leave.mutateAsync(v.id).then(() => toast.success("Signed out")).catch((e) => toast.error(getErrorMessage(e)))} aria-label={`Sign out ${v.visitorName}`}>Sign out</Button>}
          </li>
        ))}</ul></Card>
      ) : <EmptyState headingLevel={2} title="No visitors yet" />}
      {adding && <SignIn house={house} onClose={() => setAdding(false)} />}
    </div>
  );
}
