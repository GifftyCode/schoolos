import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { toast } from "@/components/ui/toast";
import { timetableApi } from "@/api/timetableApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useTimetableMutation, type TermOption } from "./hooks";

interface Props {
  open: boolean;
  onClose: () => void;
  terms: TermOption[];
  toTermId: string;
  classId?: string;
  className?: string;
}

/** Reuse another term's timetable instead of rebuilding it each term. */
export function CopyTermModal({ open, onClose, terms, toTermId, classId, className }: Props) {
  const [from, setFrom] = useState("");
  const [scope, setScope] = useState<"class" | "all">("class");
  const [result, setResult] = useState<{ copied: number; skipped: { class: string; subject?: string; reason: string }[] } | null>(null);
  const copy = useTimetableMutation(timetableApi.copyTerm);
  const others = terms.filter((t) => t.id !== toTermId);
  const toLabel = terms.find((t) => t.id === toTermId)?.label;

  const close = () => { setResult(null); copy.reset(); onClose(); };
  const run = async () => {
    try {
      const res = await copy.mutateAsync({ fromTermId: from, toTermId, ...(scope === "class" && classId ? { classId } : {}) });
      setResult(res);
      toast.success(`Copied ${res.copied} lesson(s)`);
    } catch { /* shown inline */ }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Copy a timetable"
      description={`Copy lessons into ${toLabel ?? "this term"}. Anything that would clash is skipped and listed.`}
      footer={result ? <Button onClick={close}>Done</Button> : (
        <>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={run} disabled={!from} loading={copy.isPending}>Copy lessons</Button>
        </>
      )}
    >
      <div className="space-y-4">
        {copy.isError && <Alert type="error">{getErrorMessage(copy.error)}</Alert>}
        {result ? (
          <>
            <Alert type="success">Copied {result.copied} lesson(s).</Alert>
            {result.skipped.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-fg">{result.skipped.length} skipped</p>
                <ul className="max-h-48 space-y-1.5 overflow-y-auto text-sm text-fg-muted">
                  {result.skipped.map((s, i) => <li key={i}>{s.class}{s.subject ? ` · ${s.subject}` : ""}: {s.reason}</li>)}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <SelectField label="Copy from" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Select a term…</option>
              {others.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </SelectField>
            <SelectField label="What to copy" value={scope} onChange={(e) => setScope(e.target.value as "class" | "all")}>
              {classId && <option value="class">Only {className}</option>}
              <option value="all">All classes</option>
            </SelectField>
          </>
        )}
      </div>
    </Modal>
  );
}
