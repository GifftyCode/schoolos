import { useState } from "react";
import { CalendarPlus, DoorOpen } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { visitorApi } from "@/api/visitorApi";
import type { Purpose } from "@/types/visitors";
import { useMyVisitors, useVisitAction } from "./hooks";
import { PURPOSES, PURPOSE_LABEL } from "./labels";

const localNow = () => { const d = new Date(Date.now() + 3_600_000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** A member of staff: tell the gate who is coming, and see who has arrived. */
export function MyVisitors() {
  const t = useT();
  const { data, isLoading, isError, error } = useMyVisitors();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", organisation: "", purpose: "meeting" as Purpose, expectedAt: localNow(), notes: "" });
  const expect = useVisitAction(() => visitorApi.expect({ name: f.name, phone: f.phone || undefined, organisation: f.organisation || undefined, purpose: f.purpose, expectedAt: new Date(f.expectedAt).toISOString(), notes: f.notes || undefined }));
  const cancel = useVisitAction((id: string) => visitorApi.cancel(id));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async () => { try { await expect.mutateAsync(undefined); toast.success(t("The gate has been told to expect them")); setOpen(false); setF({ ...f, name: "", phone: "", organisation: "", notes: "" }); } catch { /* shown inline */ } };

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><Button onClick={() => { expect.reset(); setOpen(true); }}><CalendarPlus className="h-4 w-4" aria-hidden="true" /> Expect a visitor</Button></div>
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-32 rounded-card" />}
      {data && data.length === 0 && <Card><EmptyState icon={DoorOpen} title="No visitors" description="Tell the gate who is coming, so they are signed in quickly and you are told when they arrive." /></Card>}
      <ul className="space-y-3">
        {data?.map((v) => (
          <li key={v._id}><Card><CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-medium text-fg">{v.name}{v.organisation ? <span className="text-fg-muted"> · {v.organisation}</span> : null}</p><p className="text-sm text-fg-muted">{t(PURPOSE_LABEL[v.purpose])} · {v.status === "expected" && v.expectedAt ? t("expected {time}", { time: formatDateTime(v.expectedAt) }) : v.checkedInAt ? t("arrived {time}", { time: formatDateTime(v.checkedInAt) }) : ""}</p></div>
            <div className="flex items-center gap-2">
              <Badge tone={v.status === "on_site" ? "success" : v.status === "expected" ? "info" : "neutral"}>{t(v.status === "on_site" ? "Here now" : v.status === "expected" ? "Expected" : v.status === "left" ? "Left" : v.status === "denied" ? "Turned away" : "Cancelled")}</Badge>
              {v.status === "expected" && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t("Cancel this visit?"))) void cancel.mutateAsync(v._id).then(() => toast.success(t("Cancelled"))).catch((err) => toast.error(getErrorMessage(err))); }}>Cancel</Button>}
            </div>
          </CardContent></Card></li>
        ))}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} title="Expect a visitor" description="The gate will see them under 'Expected today'. You'll be told when they arrive."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => void submit()} disabled={f.name.trim().length < 2} loading={expect.isPending}>Tell the gate</Button></>}>
        <div className="space-y-4">
          {expect.isError && <Alert type="error">{getErrorMessage(expect.error)}</Alert>}
          <TextField label="Visitor's name" value={f.name} onChange={set("name")} maxLength={120} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Phone (optional)" type="tel" value={f.phone} onChange={set("phone")} />
            <TextField label="Organisation (optional)" value={f.organisation} onChange={set("organisation")} />
            <SelectField label="Why are they coming?" value={f.purpose} onChange={set("purpose")}>{PURPOSES.filter((p) => p !== "collect_student").map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}</SelectField>
            <TextField label="When" type="datetime-local" value={f.expectedAt} onChange={set("expectedAt")} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
