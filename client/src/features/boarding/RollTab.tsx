import { useState } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { boardingApi } from "@/api/boardingApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { SESSION_LABEL, type RollStatus } from "@/types/boarding";
import { useBoardingMutation, useRoll } from "./hooks";

const TONE: Record<RollStatus, BadgeTone> = { pending: "neutral", present: "success", absent: "danger", exeat: "info" };
const LABEL: Record<RollStatus, string> = { pending: "Not checked", present: "Present", absent: "Not found", exeat: "On exeat" };

function Sheet({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: roll, isLoading, isError, error } = useRoll(id);
  const [busy, setBusy] = useState<string | null>(null);
  const mark = useBoardingMutation((v: { s: string; status: string }) => boardingApi.markRoll(id, v.s, v.status));
  const finish = useBoardingMutation((force: boolean) => boardingApi.finishRoll(id, force));
  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !roll) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  const open = roll.status === "in_progress";
  const left = roll.entries.filter((e) => e.status === "pending").length;
  const set = async (s: string, status: string) => { setBusy(s + status); try { await mark.mutateAsync({ s, status }); } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(null); } };
  const end = async () => {
    try { await finish.mutateAsync(false); toast.success("Roll call finished"); }
    catch (e) {
      const m = getErrorMessage(e);
      if (/haven't been checked|hasn't been checked/.test(m)) { if (window.confirm(`${m}\n\nFinish anyway?`)) { try { await finish.mutateAsync(true); toast.success("Roll call finished"); } catch (err) { toast.error(getErrorMessage(err)); } } }
      else toast.error(m);
    }
  };
  return (
    <div className="space-y-5">
      <div><button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back</button><h2 className="font-display text-2xl font-medium text-fg">{SESSION_LABEL[roll.session]}</h2>
        <p className="text-sm text-fg-muted" role="status">{open ? `${roll.entries.length - left} of ${roll.entries.length} checked` : <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Finished</span>}</p></div>
      <Card className="p-0"><ul className="divide-y divide-line" aria-label="Boarders">{roll.entries.map((e) => (
        <li key={e.studentId} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span><span className="block font-medium text-fg">{e.name}</span><span className="block text-sm text-fg-muted">{e.bed}</span></span>
          <span className="flex flex-wrap items-center gap-2"><Badge tone={TONE[e.status]} dot>{LABEL[e.status]}</Badge>
            {open && e.status !== "present" && <Button size="sm" onClick={() => set(e.studentId, "present")} loading={busy === e.studentId + "present"} aria-label={`${e.name} present`}>Present</Button>}
            {open && e.status !== "absent" && <Button size="sm" variant="secondary" onClick={() => set(e.studentId, "absent")} loading={busy === e.studentId + "absent"} aria-label={`${e.name} not found`}>Not found</Button>}
          </span>
        </li>
      ))}</ul></Card>
      {open && <Button onClick={end} loading={finish.isPending}>Finish roll call</Button>}
    </div>
  );
}

export function RollTab({ houses }: { houses: { id: string; name: string }[] }) {
  const [picked, setHouse] = useState("");
  const house = picked || houses[0]?.id || ""; // the list may still be loading when this first renders
  const [session, setSession] = useState("lights_out");
  const [roll, setRoll] = useState<string | null>(null);
  const start = useBoardingMutation(() => boardingApi.startRoll(house, session));
  const begin = async () => { try { setRoll((await start.mutateAsync(undefined)).roll.id); } catch (e) { toast.error(getErrorMessage(e)); } };
  if (roll) return <Sheet id={roll} onBack={() => setRoll(null)} />;
  return (
    <div className="max-w-md space-y-4">
      {houses.length > 1 && <SelectField label="House" value={house} onChange={(e) => setHouse(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</SelectField>}
      <SelectField label="Which roll call?" value={session} onChange={(e) => setSession(e.target.value)}>{Object.entries(SESSION_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>
      <p className="text-sm text-fg-muted">Children who are away on an exeat are marked for you. If someone isn&apos;t found, their family and the house staff are told straight away.</p>
      <Button onClick={begin} loading={start.isPending} disabled={!house}>Start or resume today&apos;s roll call</Button>
    </div>
  );
}
