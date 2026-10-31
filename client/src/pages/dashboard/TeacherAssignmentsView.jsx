import { useEffect, useState, useMemo } from "react";
import { Plus } from "lucide-react";
import { classApi } from "../../api/classApi";
import { assignmentApi } from "../../api/assignmentApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";
import { SubmissionsReviewModal } from "../../components/dashboard/SubmissionsReviewModal";
import { formatDay } from "@/lib/format";
import { FilePicker } from "@/features/assignments/FilePicker";

const emptyForm = {
  classId: "", subjectId: "", title: "", instructions: "",
  resourceUrl: "", dueDate: "", maxScore: 100, allowLateSubmission: true,
};

export default function TeacherAssignmentsView() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);

  const loadAssignments = () => {
    setLoading(true);
    assignmentApi.list({}).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  };

  useEffect(() => {
    classApi.list(isLeadership ? {} : { mine: "true" }).then(({ data }) => setClasses(data.items));
    loadAssignments();
  }, [isLeadership]);

  const selectedClass = classes.find((c) => c._id === form.classId);
  const availableSubjects = useMemo(() => {
    if (!selectedClass) return [];
    if (isLeadership) return selectedClass.subjects;
    return selectedClass.subjects.filter((s) => s.teacher && s.teacher.user._id === user._id);
  }, [selectedClass, isLeadership, user]);

  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      const { data } = await assignmentApi.create({ ...form, resourceUrl: form.resourceUrl || undefined });
      if (files.length > 0) {
        try {
          await assignmentApi.addAttachments(data.assignment._id, files);
        } catch (uploadErr) {
          // The assignment exists; don't make the teacher re-enter it. Say what to do next.
          setFormError(`The assignment was created, but the files didn't upload: ${getErrorMessage(uploadErr)} Open it from the list to attach them again.`);
          setFiles([]);
          setForm(emptyForm);
          loadAssignments();
          return;
        }
      }
      setCreateOpen(false);
      setForm(emptyForm);
      setFiles([]);
      loadAssignments();
    } catch (err) {
      const fields = parseFieldErrors(err);
      if (Object.keys(fields).length > 0) {
        setFieldErrors(fields);
        setFormError("Please fix the highlighted field(s) below.");
      } else {
        setFormError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Assignments</h1>
          <p className="mt-1 text-sm text-fg-muted">Homework and coursework you've set.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New assignment
        </Button>
      </div>

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No assignments yet — create your first one above."
          columns={[
            { key: "title", header: "Title", render: (r) => (
              <button onClick={() => setReviewingId(r._id)} className="font-medium text-fg hover:underline">
                {r.title}
              </button>
            ) },
            { key: "class", header: "Class", render: (r) => r.class.name },
            { key: "subject", header: "Subject", render: (r) => r.subject.name },
            { key: "dueDate", header: "Due", render: (r) => formatDay(r.dueDate) },
            { key: "maxScore", header: "Max score" },
          ]}
        />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New assignment" maxWidth="max-w-xl">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Class" name="classId" required value={form.classId}
              onChange={(e) => { onChange(e); setForm((f) => ({ ...f, subjectId: "" })); }}
              error={fieldErrors.classId}
            >
              <option value="">Select...</option>
              {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </SelectField>
            <SelectField label="Subject" name="subjectId" required value={form.subjectId} onChange={onChange} error={fieldErrors.subjectId} disabled={!form.classId}>
              <option value="">Select...</option>
              {availableSubjects.map((s) => <option key={s.subject._id} value={s.subject._id}>{s.subject.name}</option>)}
            </SelectField>
          </div>

          <TextField label="Title" name="title" required value={form.title} onChange={onChange} error={fieldErrors.title} />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-fg">Instructions</span>
            <textarea
              name="instructions" required rows={4} value={form.instructions} onChange={onChange}
              className="w-full rounded-md border border-line px-3.5 py-2.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
            />
            {fieldErrors.instructions && <span className="mt-1 block text-xs text-danger">{fieldErrors.instructions}</span>}
          </label>
          <TextField
            label="Resource link (optional)" name="resourceUrl" type="url"
            placeholder="https://..." value={form.resourceUrl} onChange={onChange} error={fieldErrors.resourceUrl}
          />

          <FilePicker label="Worksheets and materials (optional)" files={files} onChange={setFiles} />

          <div className="grid grid-cols-2 gap-3">
            <TextField label="Due date" name="dueDate" type="date" required value={form.dueDate} onChange={onChange} error={fieldErrors.dueDate} />
            <TextField label="Max score" name="maxScore" type="number" min="1" value={form.maxScore} onChange={onChange} error={fieldErrors.maxScore} />
          </div>

          <label className="flex items-center gap-2 text-sm text-fg">
            <input type="checkbox" name="allowLateSubmission" checked={form.allowLateSubmission} onChange={onChange} />
            Allow submissions after the due date
          </label>

          <Button type="submit" loading={saving} className="w-full">Create assignment</Button>
        </form>
      </Modal>

      {reviewingId && (
        <SubmissionsReviewModal assignmentId={reviewingId} onClose={() => { setReviewingId(null); loadAssignments(); }} />
      )}
    </div>
  );
}
