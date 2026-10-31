import { useEffect, useState } from "react";
import { assessmentApi } from "../../api/assessmentApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { AssessmentStatusBadge } from "@/features/exams/AssessmentStatusBadge";

export function ResultsEntryModal({ assessmentId, onClose }) {
  const { user } = useAuth();
  const isLeader = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);
  const [status, setStatus] = useState("open");
  const [moderationNote, setModerationNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [maxScore, setMaxScore] = useState(100);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    assessmentApi.getResultsSheet(assessmentId).then(({ data }) => {
      setSheet(data.sheet);
      setMaxScore(data.maxScore);
      setStatus(data.status ?? "published");
      setModerationNote(data.moderationNote ?? "");
    });
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [assessmentId]);

  const setScore = (studentId, score) =>
    setSheet((s) => s.map((row) => (row.studentId === studentId ? { ...row, score: score === "" ? null : Number(score) } : row)));
  const setComment = (studentId, comment) =>
    setSheet((s) => s.map((row) => (row.studentId === studentId ? { ...row, comment } : row)));

  const onSave = async () => {
    setError("");
    setMessage("");
    const entries = sheet.filter((r) => r.score !== null).map((r) => ({ studentId: r.studentId, score: r.score, comment: r.comment }));
    if (entries.length === 0) {
      setError("Enter at least one score before saving.");
      return;
    }
    setSaving(true);
    try {
      await assessmentApi.enterResults(assessmentId, entries);
      setMessage("Results saved");
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Published results are read-only for everyone; submitted ones only leadership may still correct.
  const locked = status === "published" || (status === "submitted" && !isLeader);

  const collectEntries = () =>
    sheet.filter((r) => r.score !== null).map((r) => ({ studentId: r.studentId, score: r.score, comment: r.comment }));

  const onSubmitForModeration = async () => {
    setError("");
    setMessage("");
    if (collectEntries().length === 0) {
      setError("Enter at least one score before submitting.");
      return;
    }
    if (!window.confirm("Submit these marks for moderation? You won't be able to change them unless leadership returns them to you.")) return;
    setSubmitting(true);
    try {
      await assessmentApi.enterResults(assessmentId, collectEntries()); // never submit unsaved edits
      await assessmentApi.submit(assessmentId);
      setMessage("Submitted for moderation");
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (!sheet) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={locked ? "Results" : "Enter results"} maxWidth="max-w-2xl">
      <div className="mb-3 flex items-center gap-3">
        <AssessmentStatusBadge status={status} />
      </div>
      {status === "open" && moderationNote && <div className="mb-3"><Alert type="warning" title="Returned for changes">{moderationNote}</Alert></div>}
      {status === "submitted" && !isLeader && <div className="mb-3"><Alert type="info">Submitted for moderation. These marks are locked until leadership approves or returns them.</Alert></div>}
      {status === "submitted" && isLeader && <div className="mb-3"><Alert type="info">Awaiting your approval. You can correct marks here, then approve from the Moderation tab.</Alert></div>}
      {status === "published" && <div className="mb-3"><Alert type="success">Published. Students and parents can see these results. To correct them, unpublish from Exams → Moderation first.</Alert></div>}
      <Alert type="error">{error}</Alert>
      {message && <div className="mb-3"><Alert type="success">{message}</Alert></div>}

      <div className="overflow-hidden rounded-lg border border-line">
        <table className="min-w-full divide-y divide-line text-sm">
          <thead className="bg-sunken/60">
            <tr>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Student</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Score (/{maxScore})</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Rank</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Comment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sheet.map((row) => (
              <tr key={row.studentId}>
                <td className="px-3 py-2 whitespace-nowrap">
                  <p className="font-medium text-fg">{row.name}</p>
                  <p className="text-xs text-fg-subtle">{row.studentCode}</p>
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number" min="0" max={maxScore}
                    value={row.score ?? ""}
                    onChange={(e) => setScore(row.studentId, e.target.value)}
                    disabled={locked}
                    aria-label={`Score for ${row.name}`}
                    className="w-20 rounded-md border border-line px-2 py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-sunken disabled:text-fg-muted focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
                  />
                </td>
                <td className="px-3 py-2 text-fg-muted">{row.rank ?? "—"}</td>
                <td className="px-3 py-2">
                  <input
                    value={row.comment || ""}
                    onChange={(e) => setComment(row.studentId, e.target.value)}
                    disabled={locked}
                    aria-label={`Comment for ${row.name}`}
                    placeholder="Optional"
                    className="w-full min-w-32 rounded-md border border-line px-2 py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-sunken disabled:text-fg-muted focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!locked && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={onSave} loading={saving} variant="secondary">Save results</Button>
          {!isLeader && status === "open" && (
            <Button onClick={onSubmitForModeration} loading={submitting}>Submit for moderation</Button>
          )}
        </div>
      )}
    </Modal>
  );
}
