import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { leaveApi } from "@/api/leaveApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { LeaveBalance, LeaveType } from "@/types/leave";
import { useLeaveMutation } from "./hooks";

/** Mon–Fri days between two yyyy-mm-dd dates, as a guide. The server also skips school holidays. */
export function weekdaysBetween(start: string, end: string): number {
  if (!start || !end || end < start) return 0;
  let n = 0;
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) n++;
  }
  return n;
}

interface Props { open: boolean; onClose: () => void; types: LeaveType[]; balances?: Record<string, LeaveBalance> }

export function RequestModal({ open, onClose, types, balances }: Props) {
  const [type, setType] = useState("annual");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const send = useLeaveMutation((body: Parameters<typeof leaveApi.request>[0]) => leaveApi.request(body));

  useEffect(() => { if (open) { setType("annual"); setStart(""); setEnd(""); setReason(""); setTouched(false); send.reset(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = weekdaysBetween(start, end);
  const bal = balances?.[type];
  const submit = async () => {
    setTouched(true);
    if (!start || !end) return;
    try {
      await send.mutateAsync({ type, startDate: start, endDate: end, reason: reason.trim() || undefined });
      toast.success("Leave requested. You'll be told when it's decided.");
      onClose();
    } catch { /* shown inline */ }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request leave"
      description="HR will be asked to approve it."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={send.isPending}>Send request</Button></>}
    >
      <div className="space-y-4">
        {send.isError && <Alert type="error">{getErrorMessage(send.error)}</Alert>}
        <SelectField label="Kind of leave" value={type} onChange={(e) => setType(e.target.value)}>
          {types.map((t) => {
            const b = balances?.[t.id];
            return <option key={t.id} value={t.id}>{t.label}{b && b.remaining !== null ? ` · ${b.remaining} days left` : ""}</option>;
          })}
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First day" type="date" required value={start} onChange={(e) => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} error={touched && !start ? "Choose a date" : undefined} />
          <TextField label="Last day" type="date" required value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} error={touched && !end ? "Choose a date" : undefined} />
        </div>
        {days > 0 && (
          <p className="text-sm text-fg-muted" role="status">
            About <strong className="text-fg">{days} working day{days === 1 ? "" : "s"}</strong>. Weekends and school holidays aren't counted.
            {bal && bal.remaining !== null && days > bal.remaining && <span className="mt-1 block text-warning">That's more than the {bal.remaining} day{bal.remaining === 1 ? "" : "s"} you have left of this kind of leave.</span>}
          </p>
        )}
        <Textarea label="Reason (optional)" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}
