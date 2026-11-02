import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { boardingApi } from "@/api/boardingApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { EXEAT_TYPES } from "@/types/boarding";
import { useBoardingMutation } from "./hooks";

const local = (offsetHours: number) => { const d = new Date(Date.now() + offsetHours * 3_600_000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** Ask for an exeat: leave of absence from boarding. Parents ask for their own child; house staff can arrange one for a family. */
export function ExeatForm({ student, onClose, onBehalf }: { student: { id: string; name: string }; onClose: () => void; onBehalf?: boolean }) {
  const [f, setF] = useState({ type: "weekend", destination: "", reason: "", leaveAt: local(24), returnBy: local(72), approved: true });
  const [err, setErr] = useState<string>();
  const send = useBoardingMutation(() => boardingApi.requestExeat({ studentId: student.id, type: f.type, destination: f.destination || undefined, reason: f.reason || undefined, leaveAt: new Date(f.leaveAt).toISOString(), returnBy: new Date(f.returnBy).toISOString(), ...(onBehalf ? { approved: f.approved } : {}) }));
  const submit = async () => {
    setErr(undefined);
    if (!f.leaveAt || !f.returnBy) return setErr("Choose when they leave and when they come back.");
    if (new Date(f.returnBy) <= new Date(f.leaveAt)) return setErr("They need to be back after they leave.");
    try { await send.mutateAsync(undefined); toast.success(onBehalf && f.approved ? "Exeat arranged" : "Exeat requested. The house parent will reply."); onClose(); } catch (e) { setErr(getErrorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`Exeat for ${student.name}`} description="Leave of absence from boarding." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={send.isPending}>{onBehalf ? "Save exeat" : "Send request"}</Button></>}>
      <div className="space-y-4">
        {err && <Alert type="error">{err}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Kind" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(EXEAT_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>
          <TextField label="Where will they be?" value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} placeholder="Home, Lekki" />
          <TextField label="Leaving" type="datetime-local" value={f.leaveAt} onChange={(e) => setF({ ...f, leaveAt: e.target.value })} />
          <TextField label="Back by" type="datetime-local" value={f.returnBy} onChange={(e) => setF({ ...f, returnBy: e.target.value })} />
        </div>
        <Textarea label="Reason (optional)" rows={2} maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        {onBehalf && <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={f.approved} onChange={(e) => setF({ ...f, approved: e.target.checked })} className="h-4 w-4" /> The family has asked for this: approve it now</label>}
      </div>
    </Modal>
  );
}
