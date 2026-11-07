import { useT } from "@/lib/i18n";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileText, Share2, Trash2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { studentProfileApi, type StudentDocument } from "./api";
import { DOCUMENT_CATEGORIES } from "./meta";
import { useStudentMutation } from "./hooks";

const MAX_BYTES = 10 * 1024 * 1024;
const kb = (n?: number) => (n ? (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`) : "");

function UploadModal({ studentId, open, onClose }: { studentId: string; open: boolean; onClose: () => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("other");
  const [shared, setShared] = useState(false);
  const [problem, setProblem] = useState("");

  const upload = useStudentMutation((form: FormData) => studentProfileApi.uploadDocument(studentId, form));
  const close = () => { setTitle(""); setCategory("other"); setShared(false); setProblem(""); upload.reset(); onClose(); };

  const submit = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return setProblem(t("Choose a file to upload."));
    if (file.size > MAX_BYTES) return setProblem(t("That file is over 10 MB. Compress or scan at a lower resolution."));
    if (!title.trim()) return setProblem(t("Give the document a title."));
    setProblem("");
    const form = new FormData();
    form.append("title", title.trim());
    form.append("category", category);
    form.append("sharedWithFamily", String(shared));
    form.append("file", file);
    try { await upload.mutateAsync(form); toast.success(t("Document uploaded")); close(); } catch { /* inline */ }
  };

  return (
    <Modal open={open} onClose={close} title={t("Upload a document")} description={t("PDF, JPG, PNG, DOC or DOCX, up to 10 MB.")}
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button onClick={submit} loading={upload.isPending}>Upload</Button></>}>
      <div className="space-y-4">
        {problem && <Alert type="error">{problem}</Alert>}
        {upload.isError && <Alert type="error">{getErrorMessage(upload.error)}</Alert>}
        <div>
          <label htmlFor="doc-file" className="mb-1.5 block text-sm font-medium text-fg">{t("File")}</label>
          <input id="doc-file" ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
            className="block w-full text-sm text-fg-muted file:mr-3 file:rounded-control file:border-0 file:bg-sunken file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-fg hover:file:bg-line" />
        </div>
        <TextField label="Title" required placeholder={t("e.g. Birth certificate")} value={title} onChange={(e) => setTitle(e.target.value)} />
        <SelectField label="Type" value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(DOCUMENT_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
        </SelectField>
        <Checkbox label={t("Share with the family")} description={t("Parents and guardians will be able to download it. Leave off for internal records.")} checked={shared} onCheckedChange={(c) => setShared(c === true)} />
      </div>
    </Modal>
  );
}

export function DocumentsTab({ studentId }: { studentId: string }) {
  const t = useT();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["student", studentId, "documents"], queryFn: () => studentProfileApi.documents(studentId) });
  const remove = useStudentMutation((id: string) => studentProfileApi.deleteDocument(studentId, id));

  const download = async (d: StudentDocument) => {
    setBusy(d._id);
    try { await downloadFile(`/students/${studentId}/documents/${d._id}/download`, undefined, d.fileName); }
    catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(null); }
  };
  const onDelete = async (d: StudentDocument) => {
    if (!window.confirm(t("Delete \"{title}\"? This can't be undone.", { title: d.title }))) return;
    try { await remove.mutateAsync(d._id); toast.success(t("Document deleted")); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  const docs = data?.documents ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-fg-muted">
          {t(data?.canUpload ? "Records kept for this student. Only the school office sees these unless you share them." : "Documents the school has shared with you.")}
        </p>
        {data?.canUpload && <Button onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4" aria-hidden="true" /> {t("Upload")}</Button>}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-32 rounded-card" />}
      {data && docs.length === 0 && <p className="rounded-card border border-dashed border-line-strong p-10 text-center text-sm text-fg-muted">{t("No documents yet.")}</p>}

      <ul className="divide-y divide-line rounded-card border border-line bg-surface shadow-soft">
        {docs.map((d) => (
          <li key={d._id} className="flex flex-wrap items-center gap-4 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong"><FileText className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-fg">{d.title}</p>
              <p className="truncate text-xs text-fg-muted">{t(DOCUMENT_CATEGORIES[d.category] ?? d.category)} · {d.fileName} {kb(d.size) && `· ${kb(d.size)}`} · {formatDay(d.uploadedAt)}</p>
            </div>
            {d.canDelete && d.sharedWithFamily && <Badge tone="info"><Share2 className="h-3 w-3" aria-hidden="true" /> {t("Shared with family")}</Badge>}
            <Button size="sm" variant="secondary" onClick={() => download(d)} loading={busy === d._id}><FileDown className="h-4 w-4" aria-hidden="true" /> {t("Download")}</Button>
            {d.canDelete && <Button size="icon" variant="ghost" aria-label={t("Delete {title}", { title: d.title })} onClick={() => onDelete(d)}><Trash2 className="h-4 w-4 text-danger" /></Button>}
          </li>
        ))}
      </ul>
      {data?.canUpload && <UploadModal studentId={studentId} open={uploadOpen} onClose={() => setUploadOpen(false)} />}
    </div>
  );
}
