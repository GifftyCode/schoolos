import { useEffect, useState } from "react";
import { assignmentApi } from "../../api/assignmentApi";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { FileList } from "@/features/assignments/FileList";
import { FilePicker } from "@/features/assignments/FilePicker";

export function SubmissionsReviewModal({ assignmentId, onClose }) {
  const [roster, setRoster] = useState(null);
  const [maxScore, setMaxScore] = useState(100);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [gradeForm, setGradeForm] = useState({ score: "", feedback: "" });
  const [saving, setSaving] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [uploading, setUploading] = useState(false);

  const loadAssignment = () => assignmentApi.get(assignmentId).then(({ data }) => setAttachments(data.assignment.attachments || []));
  useEffect(() => { loadAssignment(); /* eslint-disable-next-line */ }, [assignmentId]);

  const uploadNew = async () => {
    setError("");
    setUploading(true);
    try {
      const { data } = await assignmentApi.addAttachments(assignmentId, newFiles);
      setAttachments(data.attachments);
      setNewFiles([]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  const removeAttachment = async (file) => {
    if (!window.confirm(`Remove ${file.fileName} from this assignment?`)) return;
    try {
      const { data } = await assignmentApi.removeAttachment(assignmentId, file._id);
      setAttachments(data.attachments);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const load = () => {
    assignmentApi.listSubmissions(assignmentId).then(({ data }) => {
      setRoster(data.roster);
      setMaxScore(data.maxScore);
    });
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [assignmentId]);

  const openGrade = (row) => {
    setExpandedId(row.studentId);
    setGradeForm({
      score: row.submission?.score ?? "",
      feedback: row.submission?.feedback ?? "",
    });
  };

  const saveGrade = async (studentId) => {
    setError("");
    setSaving(true);
    try {
      await assignmentApi.grade(assignmentId, studentId, {
        score: Number(gradeForm.score),
        feedback: gradeForm.feedback,
      });
      setExpandedId(null);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const statusFor = (row) => {
    if (!row.submission) return "pending";
    if (row.submission.score !== null) return "graded";
    if (row.submission.isLate) return "late";
    return "submitted";
  };

  if (!roster) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Submissions" maxWidth="max-w-2xl">
      <Alert type="error">{error}</Alert>
      <p className="text-sm text-fg-muted">
        {roster.filter((r) => r.submission).length} of {roster.length} students have submitted.
      </p>

      <section className="mt-4 rounded-card border border-line p-4" aria-label="Assignment materials">
        <h3 className="mb-2 text-sm font-medium text-fg">Worksheets and materials</h3>
        <FileList files={attachments} pathFor={(id) => `/assignments/${assignmentId}/attachments/${id}`} onRemove={removeAttachment} />
        {attachments.length === 0 && <p className="mb-2 text-sm text-fg-muted">Nothing attached yet.</p>}
        <div className="mt-3">
          <FilePicker label="Add files" files={newFiles} onChange={setNewFiles} alreadyAttached={attachments.length} />
          {newFiles.length > 0 && <Button className="mt-3" size="sm" onClick={uploadNew} loading={uploading}>Upload {newFiles.length} file{newFiles.length > 1 ? "s" : ""}</Button>}
        </div>
      </section>

      <ul className="mt-4 divide-y divide-line">
        {roster.map((row) => (
          <li key={row.studentId} className="py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-fg">{row.name}</p>
                <p className="text-xs text-fg-subtle">{row.studentCode}</p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={statusFor(row)} />
                {row.submission?.score !== null && row.submission?.score !== undefined && (
                  <span className="text-sm text-fg-muted">{row.submission.score}/{maxScore}</span>
                )}
                {row.submission && (
                  <Button variant="ghost" onClick={() => openGrade(row)}>
                    {row.submission.score !== null ? "Edit grade" : "Grade"}
                  </Button>
                )}
              </div>
            </div>

            {expandedId === row.studentId && (
              <div className="mt-3 rounded-md border border-line bg-sunken/40 p-3">
                {row.submission.content && (
                  <p className="mb-2 whitespace-pre-wrap text-sm text-fg">{row.submission.content}</p>
                )}
                {row.submission.files?.length > 0 && (
                  <div className="mb-2">
                    <FileList
                      label={`Files from ${row.name}`}
                      files={row.submission.files}
                      pathFor={(id) => `/assignments/${assignmentId}/submissions/${row.studentId}/files/${id}`}
                    />
                  </div>
                )}
                {row.submission.resourceUrl && (
                  <a href={row.submission.resourceUrl} target="_blank" rel="noreferrer" className="mb-2 block text-sm text-fg underline">
                    {row.submission.resourceUrl}
                  </a>
                )}
                <div className="flex items-end gap-3">
                  <TextField
                    label={`Score (out of ${maxScore})`} type="number" min="0" max={maxScore}
                    value={gradeForm.score} onChange={(e) => setGradeForm((f) => ({ ...f, score: e.target.value }))}
                    className="w-40"
                  />
                  <TextField
                    label="Feedback (optional)" value={gradeForm.feedback}
                    onChange={(e) => setGradeForm((f) => ({ ...f, feedback: e.target.value }))}
                    className="flex-1"
                  />
                  <Button onClick={() => saveGrade(row.studentId)} loading={saving}>Save</Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
