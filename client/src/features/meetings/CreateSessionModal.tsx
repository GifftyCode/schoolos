import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useCreateSession } from "./hooks";

const todayLocal = () => new Date().toLocaleDateString("en-CA");
const blank = { title: "", date: todayLocal(), startTime: "14:00", endTime: "16:00", slotMinutes: "15", mode: "in_person" as "in_person" | "online", location: "", onlineLink: "" };

/** Offer a block of time that parents can book in equal slots. */
export function CreateSessionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [f, setF] = useState(blank);
  const create = useCreateSession();
  useEffect(() => { if (open) { setF(blank); create.reset(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async () => {
    try {
      const r = await create.mutateAsync({
        title: f.title || undefined, date: f.date, startTime: f.startTime, endTime: f.endTime, slotMinutes: Number(f.slotMinutes),
        mode: f.mode, location: f.mode === "in_person" ? f.location || undefined : undefined, onlineLink: f.mode === "online" ? f.onlineLink : undefined,
      });
      toast.success(t("Session created with {n} meeting times", { n: r.slots }));
      onClose();
    } catch { /* shown inline */ }
  };

  return (
    <Modal open={open} onClose={onClose} title="Offer meeting times" description="Parents of your students can book one of the times in this block."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={create.isPending}>Create session</Button></>}>
      <div className="space-y-4">
        {create.isError && <Alert type="error">{getErrorMessage(create.error)}</Alert>}
        <TextField label="Title (optional)" placeholder={t("Parent-teacher meetings")} value={f.title} onChange={set("title")} maxLength={120} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Date" type="date" min={todayLocal()} value={f.date} onChange={set("date")} />
          <SelectField label="Length of each meeting" value={f.slotMinutes} onChange={set("slotMinutes")}>
            {[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{t("{n} minutes", { n: m })}</option>)}
          </SelectField>
          <TextField label="From" type="time" value={f.startTime} onChange={set("startTime")} />
          <TextField label="Until" type="time" value={f.endTime} onChange={set("endTime")} />
        </div>
        <SelectField label="Where" value={f.mode} onChange={set("mode")}>
          <option value="in_person">In person</option>
          <option value="online">Online</option>
        </SelectField>
        {f.mode === "in_person"
          ? <TextField label="Room or place (optional)" placeholder={t("e.g. Room 12")} value={f.location} onChange={set("location")} />
          : <TextField label="Meeting link" type="url" placeholder="https://" value={f.onlineLink} onChange={set("onlineLink")} hint="A Google Meet, Zoom or Teams link. Parents see it once they have booked." />}
      </div>
    </Modal>
  );
}
