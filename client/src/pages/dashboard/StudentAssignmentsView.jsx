import { useEffect, useState } from "react";
import { assignmentApi } from "../../api/assignmentApi";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

export default function StudentAssignmentsView() {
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
      <h1 className="font-display text-2xl text-navy-900">Assignments</h1>
      <p className="mt-1 text-sm text-navy-500">Homework and coursework for your class.</p>

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No assignments yet."
          columns={[
            { key: "title", header: "Title", render: (r) => (
              <button onClick={() => setOpenId(r._id)} className="font-medium text-navy-900 hover:underline">
                {r.title}
              </button>
            ) },
            { key: "subject", header: "Subject", render: (r) => r.subject.name },
            { key: "dueDate", header: "Due", render: (r) => new Date(r.dueDate).toLocaleDateString() },
            { key: "status", header: "Status", render: (r) => (
              <span className="flex items-center gap-2">
                <StatusBadge status={r.mySubmission.status} />
                {r.mySubmission.score !== null && r.mySubmission.score !== undefined && (
                  <span className="text-xs text-navy-500">{r.mySubmission.score}/{r.maxScore}</span>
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
  const [assignment, setAssignment] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [form, setForm] = useState({ content: "", resourceUrl: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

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
      const { data } = await assignmentApi.submit(assignmentId, {
        content: form.content || undefined,
        resourceUrl: form.resourceUrl || undefined,
      });
      setSubmission(data.submission);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!assignment) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={assignment.title} maxWidth="max-w-lg">
      <div className="space-y-1 text-sm text-navy-500">
        <p>{assignment.subject.name} · {assignment.class.name}</p>
        <p>Due {new Date(assignment.dueDate).toLocaleDateString()} · Max score {assignment.maxScore}</p>
      </div>

      <p className="mt-4 whitespace-pre-wrap text-sm text-charcoal">{assignment.instructions}</p>
      {assignment.resourceUrl && (
        <a href={assignment.resourceUrl} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-navy-700 underline">
          {assignment.resourceUrl}
        </a>
      )}

      {isGraded ? (
        <div className="mt-6 rounded-md border border-navy-100 bg-navy-50/50 p-4">
          <p className="font-display text-lg text-navy-900">{submission.score}/{assignment.maxScore}</p>
          {submission.feedback && <p className="mt-2 text-sm text-navy-600">{submission.feedback}</p>}
          <p className="mt-2 text-xs text-navy-400">This submission has been graded and can no longer be changed.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          {isPastDue && !assignment.allowLateSubmission && (
            <Alert type="error">The deadline has passed — this assignment no longer accepts submissions.</Alert>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-navy-900">Your response</span>
            <textarea
              rows={5} value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              className="w-full rounded-md border border-navy-100 px-3.5 py-2.5 text-sm focus:border-navy-500 focus:outline-hidden focus:ring-1 focus:ring-navy-500"
            />
          </label>
          <TextField
            label="Or a resource link (optional)" type="url" placeholder="https://..."
            value={form.resourceUrl} onChange={(e) => setForm((f) => ({ ...f, resourceUrl: e.target.value }))}
          />
          <Button type="submit" loading={saving} className="w-full" disabled={isPastDue && !assignment.allowLateSubmission}>
            {submission ? "Resubmit" : "Submit"}
          </Button>
          {submission && (
            <p className="text-center text-xs text-navy-400">
              Submitted {new Date(submission.submittedAt).toLocaleString()}
              {submission.isLate && " (late)"}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}
