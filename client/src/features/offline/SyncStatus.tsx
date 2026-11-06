import { useState } from "react";
import { useT } from "@/lib/i18n";
import { AlertTriangle, CloudUpload, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useOnline } from "@/lib/useOnline";
import { dismiss, keepTheirs, syncQueue, chooseMine } from "./sync";
import { useSyncSnapshot } from "./useSync";
import type { QueuedRegister } from "./types";

const STATUS_LABEL = { present: "present", late: "late", absent: "absent", excused: "excused" } as const;
const tally = (r: QueuedRegister) => (["present", "late", "absent", "excused"] as const).map((s) => [s, r.entries.filter((e) => e.status === s).length] as const).filter(([, n]) => n > 0).map(([s, n]) => `${n} ${STATUS_LABEL[s]}`).join(", ");

function Item({ reg }: { reg: QueuedRegister }) {
  const t = useT();
  return (
    <li className="space-y-3 rounded-card border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-fg">{reg.label}</p>
          <p className="text-sm text-fg-muted">{reg.sub} · {reg.ref.date}</p>
          <p className="text-xs text-fg-subtle">Taken {formatDateTime(new Date(reg.savedAt))} · {tally(reg)}</p>
        </div>
        <Badge tone={reg.state === "waiting" ? "info" : reg.state === "conflict" ? "warning" : "danger"}>{t(reg.state === "waiting" ? "Waiting to send" : reg.state === "conflict" ? "Needs your decision" : "Couldn't be saved")}</Badge>
      </div>
      {reg.state === "conflict" && reg.conflicts && (
        <>
          <p className="text-sm text-fg-muted">The rest of this register was saved. For these students someone else changed the mark while you were offline, so yours wasn't applied:</p>
          <ul className="divide-y divide-line rounded-control border border-line text-sm">
            {reg.conflicts.map((c) => (
              <li key={c.studentId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="font-medium text-fg">{c.name}</span>
                <span className="text-fg-muted">Now marked <strong className="text-fg">{c.current ?? "nothing"}</strong>; you marked <strong className="text-fg">{c.yours}</strong></span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void chooseMine(reg.id)}>{t("Use my marks")}</Button>
            <Button size="sm" variant="secondary" onClick={() => void keepTheirs(reg.id)}>{t("Keep theirs")}</Button>
          </div>
        </>
      )}
      {reg.state === "failed" && (
        <>
          <Alert type="error">{reg.error}</Alert>
          <Button size="sm" variant="secondary" onClick={() => void dismiss(reg.id)}>Dismiss</Button>
        </>
      )}
    </li>
  );
}

/** A small chip beside the bell whenever registers are waiting to be sent, with a dialog to see and resolve them. */
export function SyncStatus() {
  const t = useT();
  const s = useSyncSnapshot();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  if (s.items.length === 0) return null;
  const attention = s.conflicts + s.failed;
  const label = attention ? `${attention} register${attention === 1 ? "" : "s"} need${attention === 1 ? "s" : ""} attention` : s.syncing ? t("Sending registers…") : `${s.waiting} register${s.waiting === 1 ? "" : "s"} waiting to send`;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${label}. Open details`}
        className={cn("inline-flex h-10 items-center gap-2 rounded-control border px-3 text-sm font-medium transition-colors", attention ? "border-warning/40 bg-warning-soft text-warning" : "border-line bg-surface text-fg-muted hover:bg-sunken")}>
        {attention ? <AlertTriangle className="h-4 w-4" aria-hidden="true" /> : s.syncing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudUpload className="h-4 w-4" aria-hidden="true" />}
        <span className="hidden sm:inline">{label}</span>
        <span className="sm:hidden" aria-hidden="true">{attention || s.waiting}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Registers on this device")} maxWidth="max-w-2xl"
        description="Registers taken without a connection are kept safely here and sent automatically. Nothing is lost if you close the app."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{t("Close")}</Button><Button disabled={!online || s.waiting === 0} loading={s.syncing} onClick={() => void syncQueue().then((n) => n > 0 && toast.success(`${n} register${n === 1 ? "" : "s"} sent`))}>{t("Send now")}</Button></>}>
        <div className="space-y-4">
          {!online && <Alert type="info">You're offline. These will be sent when you're back online.</Alert>}
          <ul aria-label="Registers waiting" className="space-y-3">{s.items.map((r) => <Item key={r.id} reg={r} />)}</ul>
        </div>
      </Modal>
    </>
  );
}
