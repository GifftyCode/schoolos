import { useEffect, useState } from "react";
import { assessmentApi } from "../../api/assessmentApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

export function ResultsEntryModal({ assessmentId, onClose }) {
  const [sheet, setSheet] = useState(null);
  const [maxScore, setMaxScore] = useState(100);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    assessmentApi.getResultsSheet(assessmentId).then(({ data }) => {
      setSheet(data.sheet);
      setMaxScore(data.maxScore);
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

  if (!sheet) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Enter results" maxWidth="max-w-2xl">
      <Alert type="error">{error}</Alert>
      {message && <div className="mb-3"><Alert type="success">{message}</Alert></div>}

      <div className="overflow-hidden rounded-lg border border-navy-100">
        <table className="min-w-full divide-y divide-navy-100 text-sm">
          <thead className="bg-navy-50/60">
            <tr>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Student</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Score (/{maxScore})</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Rank</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Comment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-100">
            {sheet.map((row) => (
              <tr key={row.studentId}>
                <td className="px-3 py-2 whitespace-nowrap">
                  <p className="font-medium text-navy-900">{row.name}</p>
                  <p className="text-xs text-navy-400">{row.studentCode}</p>
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number" min="0" max={maxScore}
                    value={row.score ?? ""}
                    onChange={(e) => setScore(row.studentId, e.target.value)}
                    className="w-20 rounded-md border border-navy-100 px-2 py-1.5 text-sm focus:border-navy-500 focus:outline-hidden focus:ring-1 focus:ring-navy-500"
                  />
                </td>
                <td className="px-3 py-2 text-navy-500">{row.rank ?? "—"}</td>
                <td className="px-3 py-2">
                  <input
                    value={row.comment || ""}
                    onChange={(e) => setComment(row.studentId, e.target.value)}
                    placeholder="Optional"
                    className="w-full min-w-32 rounded-md border border-navy-100 px-2 py-1.5 text-sm focus:border-navy-500 focus:outline-hidden focus:ring-1 focus:ring-navy-500"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Button onClick={onSave} loading={saving} className="mt-4">Save results</Button>
    </Modal>
  );
}
