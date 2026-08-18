import { useEffect, useState } from "react";
import { assignmentApi } from "../../api/assignmentApi";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { getErrorMessage } from "../../utils/getErrorMessage";

export function SubmissionsReviewModal({ assignmentId, onClose }) {
  const [roster, setRoster] = useState(null);
  const [maxScore, setMaxScore] = useState(100);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [gradeForm, setGradeForm] = useState({ score: "", feedback: "" });
  const [saving, setSaving] = useState(false);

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
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Submissions" maxWidth="max-w-2xl">
      <Alert type="error">{error}</Alert>
      <p className="text-sm text-navy-500">
        {roster.filter((r) => r.submission).length} of {roster.length} students have submitted.
      </p>

      <ul className="mt-4 divide-y divide-navy-100">
        {roster.map((row) => (
          <li key={row.studentId} className="py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-navy-900">{row.name}</p>
                <p className="text-xs text-navy-400">{row.studentCode}</p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={statusFor(row)} />
                {row.submission?.score !== null && row.submission?.score !== undefined && (
                  <span className="text-sm text-navy-500">{row.submission.score}/{maxScore}</span>
                )}
                {row.submission && (
                  <Button variant="ghost" onClick={() => openGrade(row)}>
                    {row.submission.score !== null ? "Edit grade" : "Grade"}
                  </Button>
                )}
              </div>
            </div>

            {expandedId === row.studentId && (
              <div className="mt-3 rounded-md border border-navy-100 bg-navy-50/40 p-3">
                {row.submission.content && (
                  <p className="mb-2 whitespace-pre-wrap text-sm text-charcoal">{row.submission.content}</p>
                )}
                {row.submission.resourceUrl && (
                  <a href={row.submission.resourceUrl} target="_blank" rel="noreferrer" className="mb-2 block text-sm text-navy-700 underline">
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
