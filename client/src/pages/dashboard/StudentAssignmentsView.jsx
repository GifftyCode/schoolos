import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { assignmentApi } from "../../api/assignmentApi";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { formatDateTime, formatDay } from "@/lib/format";
import { FileList } from "@/features/assignments/FileList";
import { FilePicker } from "@/features/assignments/FilePicker";

export default function StudentAssignmentsView() {
  const t = useT();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);

  const load = () => {
    setLoading(true);
    assignmentApi.list({}).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Assignments")}</h1>
      <p className="mt-1 text-sm text-fg-muted">{t("Homework and coursework for your class.")}</p>

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No assignments yet."
          columns={[
            { key: "title", header: "Title", render: (r) => (
              <button onClick={() => setOpenId(r._id)} className="font-medium text-fg hover:underline">
                {r.title}
              </button>
            ) },
            { key: "subject", header: "Subject", render: (r) => r.subject.name },
            { key: "dueDate", header: "Due", render: (r) => formatDay(r.dueDate) },
            { key: "status", header: "Status", render: (r) => (
              <span className="flex items-center gap-2">
                <StatusBadge status={r.mySubmission.status} />
                {r.mySubmission.score !== null && r.mySubmission.score !== undefined && (
                  <span className="text-xs text-fg-muted">{r.mySubmission.score}/{r.maxScore}</span>
                )}
              </span>
            ) },
          ]}
        />
      </div>

      {openId && (
        <AssignmentSubmitModal assignmentId={openId} onClose={() => { setOpenId(null); load(); }} />
      )}
    </div>
  );
}

function AssignmentSubmitModal({ assignmentId, onClose }) {
  const t = useT();
  const [assignment, setAssignment] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [form, setForm] = useState({ content: "", resourceUrl: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [newFiles, setNewFiles] = useState([]);
  const [keptIds, setKeptIds] = useState(null); // null = keep every earlier file

  useEffect(() => {
    Promise.all([assignmentApi.get(assignmentId), assignmentApi.mySubmission(assignmentId)]).then(
      ([a, s]) => {
        setAssignment(a.data.assignment);
        setSubmission(s.data.submission);
        if (s.data.submission) {
          setForm({ content: s.data.submission.content || "", resourceUrl: s.data.submission.resourceUrl || "" });
        }
      }
    );
  }, [assignmentId]);

  const isGraded = submission?.score !== null && submission?.score !== undefined;
  const isPastDue = assignment && new Date() > new Date(assignment.dueDate);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const needsForm = newFiles.length > 0 || keptIds !== null;
      let payload = { content: form.content || undefined, resourceUrl: form.resourceUrl || undefined };
      if (needsForm) {
        // Files (or removing earlier ones) require a multipart request.
        payload = new FormData();
        payload.append("content", form.content || "");
        payload.append("resourceUrl", form.resourceUrl || "");
        if (keptIds !== null) payload.append("keepFileIds", JSON.stringify(keptIds));
        newFiles.forEach((f) => payload.append("files", f));
      }
      const { data } = await assignmentApi.submit(assignmentId, payload);
      setSubmission(data.submission);
      setNewFiles([]);
      setKeptIds(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!assignment) {
    return (
      <Modal open onClose={onClose} title={t("Loading…")}>
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={assignment.title} maxWidth="max-w-lg">
      <div className="space-y-1 text-sm text-fg-muted">
        <p>{assignment.subject.name} · {assignment.class.name}</p>
        <p>{t("Due {date} · Max score {max}", { date: formatDay(assignment.dueDate), max: assignment.maxScore })}</p>
      </div>

      <p className="mt-4 whitespace-pre-wrap text-sm text-fg">{assignment.instructions}</p>
      {assignment.resourceUrl && (
        <a href={assignment.resourceUrl} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-fg underline">
          {assignment.resourceUrl}
        </a>
      )}
      {assignment.attachments?.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-sm font-medium text-fg">{t("Materials from your teacher")}</p>
          <FileList label={t("Materials from your teacher")} files={assignment.attachments} pathFor={(id) => `/assignments/${assignmentId}/attachments/${id}`} />
        </div>
      )}

      {isGraded ? (
        <div className="mt-6 rounded-md border border-line bg-sunken/50 p-4">
          <p className="font-display text-lg text-fg">{submission.score}/{assignment.maxScore}</p>
          {submission.feedback && <p className="mt-2 text-sm text-fg-muted">{submission.feedback}</p>}
          <p className="mt-2 text-xs text-fg-subtle">{t("This submission has been graded and can no longer be changed.")}</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          {isPastDue && !assignment.allowLateSubmission && (
            <Alert type="error">{t("The deadline has passed — this assignment no longer accepts submissions.")}</Alert>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-fg">{t("Your response")}</span>
            <textarea
              rows={5} value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              className="w-full rounded-md border border-line px-3.5 py-2.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
            />
          </label>
          <TextField
            label={t("Or a resource link (optional)")} type="url" placeholder="https://..."
            value={form.resourceUrl} onChange={(e) => setForm((f) => ({ ...f, resourceUrl: e.target.value }))}
          />
          {submission?.files?.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-medium text-fg">{t("Files you've already submitted")}</p>
              <FileList
                label={t("Your submitted files")}
                files={(submission.files || []).filter((f) => keptIds === null || keptIds.includes(f._id))}
                pathFor={(id) => `/assignments/${assignmentId}/submissions/${submission.student}/files/${id}`}
                onRemove={(file) => setKeptIds((ids) => (ids ?? submission.files.map((f) => f._id)).filter((id) => id !== file._id))}
              />
            </div>
          )}
          <FilePicker
            label={t("Attach your work (optional)")} files={newFiles} onChange={setNewFiles}
            alreadyAttached={(submission?.files || []).filter((f) => keptIds === null || keptIds.includes(f._id)).length}
            hint={t("Photos of handwritten work, documents or slides. Up to 5 files, 10 MB each.")}
          />
          <Button type="submit" loading={saving} className="w-full" disabled={isPastDue && !assignment.allowLateSubmission}>
            {t(submission ? "Resubmit" : "Submit")}
          </Button>
          {submission && (
            <p className="text-center text-xs text-fg-subtle">
              {t("Submitted {date}", { date: formatDateTime(submission.submittedAt) })}
              {submission.isLate && ` (${t("late")})`}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}
