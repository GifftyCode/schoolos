import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { Skeleton } from "@/components/ui/Skeleton";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useContacts, useStart } from "./hooks";

interface Props {
  open: boolean;
  onClose: () => void;
  onStarted: (conversationId: string) => void;
}

export function NewMessageModal({ open, onClose, onStarted }: Props) {
  const t = useT();
  const { data: groups, isLoading, isError } = useContacts(open);
  const start = useStart();
  const [studentId, setStudentId] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [body, setBody] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStudentId(""); setRecipientId(""); setBody(""); setTouched(false); start.reset();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // A single child is the common case for parents: don't make them choose.
  useEffect(() => { if (groups?.length === 1 && !studentId) setStudentId(groups[0]!.student.id); }, [groups, studentId]);
  const group = groups?.find((g) => g.student.id === studentId);
  useEffect(() => { if (group?.people.length === 1) setRecipientId(group.people[0]!.userId); else if (!group?.people.some((p) => p.userId === recipientId)) setRecipientId(""); }, [group]); // eslint-disable-line react-hooks/exhaustive-deps

  const invalid = !studentId || !recipientId || !body.trim();
  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    try {
      const res = await start.mutateAsync({ studentId, recipientId, body: body.trim() });
      onStarted(res.conversation._id);
      onClose();
    } catch { /* shown inline */ }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New message"
      description="Messages are private between you and the person you choose."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={start.isPending}>Send</Button></>}
    >
      <div className="space-y-4">
        {start.isError && <Alert type="error">{getErrorMessage(start.error)}</Alert>}
        {isLoading ? <Skeleton className="h-32" /> : isError ? <Alert type="error">{t("Couldn't load who you can message.")}</Alert> : !groups?.length ? (
          <Alert type="info">{t("There's nobody to message yet. Messages open up once a student is assigned to a class with a teacher.")}</Alert>
        ) : (
          <>
            <SelectField label="About" required value={studentId} onChange={(e) => setStudentId(e.target.value)} error={touched && !studentId ? "Choose a student" : undefined}>
              <option value="">Choose a student…</option>
              {groups.map((g) => <option key={g.student.id} value={g.student.id}>{g.student.name}{g.student.className ? ` · ${g.student.className}` : ""}</option>)}
            </SelectField>
            <SelectField label="To" required value={recipientId} onChange={(e) => setRecipientId(e.target.value)} disabled={!group} error={touched && !recipientId ? "Choose who to message" : undefined}>
              <option value="">{group ? "Choose a person…" : "Choose a student first"}</option>
              {group?.people.map((p) => <option key={p.userId} value={p.userId}>{p.name} · {p.label}</option>)}
            </SelectField>
            <Textarea label="Message" required rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} error={touched && !body.trim() ? "Write a message" : undefined} />
          </>
        )}
      </div>
    </Modal>
  );
}
