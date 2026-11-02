import { useState } from "react";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { FormModal } from "@/components/FormModal";
import { privacyApi } from "@/api/privacyApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ErasureRequest } from "@/types/privacy";
import { useErasureRequests, usePrivacyMutation, usePrivacyOptions } from "./hooks";

export const STATUS: Record<string, { label: string; tone: BadgeTone }> = { pending: { label: "Waiting for the school", tone: "warning" }, completed: { label: "Erased", tone: "success" }, declined: { label: "Declined", tone: "danger" }, cancelled: { label: "Withdrawn", tone: "neutral" } };

function Person({ id, name, you, open }: { id: string; name: string; you: boolean; open?: ErasureRequest }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const ask = usePrivacyMutation((reason: string) => privacyApi.ask(id, reason));
  const cancel = usePrivacyMutation((rid: string) => privacyApi.cancel(rid));
  const first = name.split(" ")[0];
  async function download() {
    setBusy(true);
    try { await privacyApi.download(id); } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Card><CardContent className="space-y-4">
      <h2 className="font-display text-xl font-medium text-fg">{you ? "Your data" : `${name}'s data`}</h2>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => void download()} loading={busy}><Download className="h-4 w-4" aria-hidden="true" /> Download {you ? "my" : `${first}'s`} data</Button>
        {open
          ? <Button variant="ghost" onClick={() => cancel.mutate(open.id, { onSuccess: () => toast.success("Request withdrawn"), onError: (e) => toast.error(getErrorMessage(e)) })}>Withdraw erasure request for {you ? "me" : first}</Button>
          : <Button variant="ghost" onClick={() => setAsking(true)}>Ask for {you ? "my" : `${first}'s`} data to be erased</Button>}
      </div>
      {open && <Alert type="info">Your request of {formatDay(open.createdAt)} is with the school office. You&apos;ll be told when it&apos;s decided.</Alert>}
      {asking && (
        <FormModal title={`Erase ${you ? "my" : `${first}'s`} data?`} description="The school will review this. Names and contact details are removed. Records the school must keep by law (fees, results, health) stay, without a name." fields={[{ name: "reason", label: "Why? (optional)", type: "textarea" }]} submitLabel="Send request" success="Request sent to the school office" onSubmit={(v) => ask.mutateAsync(v.reason ?? "")} onClose={() => setAsking(false)} />
      )}
    </CardContent></Card>
  );
}

export function MyData() {
  const opts = usePrivacyOptions();
  const reqs = useErasureRequests();
  if (opts.isLoading) return <Skeleton className="h-40 w-full" />;
  if (opts.isError || !opts.data) return <Alert type="error">{getErrorMessage(opts.error)}</Alert>;
  const open = (id: string) => reqs.data?.requests.find((r) => r.subjectId === id && r.status === "pending");
  const history = (reqs.data?.requests ?? []).filter((r) => r.status !== "pending");
  return (
    <div className="space-y-5">
      <Alert type="info">You can download a copy of everything the school holds about you, and ask for your details to be erased. Passwords are never included in a download.</Alert>
      <Person id={opts.data.me.id} name={opts.data.me.name} you open={open(opts.data.me.id)} />
      {opts.data.children.map((c) => <Person key={c.id} id={c.id} name={c.name} you={false} open={open(c.id)} />)}
      {history.length > 0 && (
        <section aria-label="Past requests" className="space-y-2">
          <h2 className="font-display text-lg font-medium text-fg">Past requests</h2>
          <ul className="space-y-2">
            {history.map((r) => (
              <li key={r.id} className="rounded-card border border-line bg-surface p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-fg">{r.subjectName}</span><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge><span className="text-fg-subtle">{formatDay(r.createdAt)}</span></div>
                {r.decisionNote && <p className="mt-1 text-fg-muted">{r.decisionNote}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
