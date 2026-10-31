import { useEffect, useState, useMemo } from "react";
import { Plus } from "lucide-react";
import { classApi } from "../../api/classApi";
import { assessmentApi } from "../../api/assessmentApi";
import { settingsApi } from "../../api/settingsApi";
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
import { ResultsEntryModal } from "../../components/dashboard/ResultsEntryModal";
import { formatDay } from "@/lib/format";
import { AssessmentStatusBadge } from "@/features/exams/AssessmentStatusBadge";

const emptyForm = {
  classId: "", subjectId: "", termId: "", name: "", type: "exam",
  maxScore: 100, weight: 100, date: new Date().toISOString().slice(0, 10),
};

export default function TeacherAssessmentsView() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [enteringId, setEnteringId] = useState(null);

  const loadAssessments = () => {
    setLoading(true);
    assessmentApi.list({}).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  };

  useEffect(() => {
    classApi.list(isLeadership ? {} : { mine: "true" }).then(({ data }) => setClasses(data.items));
    settingsApi.get().then(({ data }) => setAcademicYears(data.settings.academicYears));
    loadAssessments();
  }, [isLeadership]);

  const selectedClass = classes.find((c) => c._id === form.classId);
  const availableSubjects = useMemo(() => {
    if (!selectedClass) return [];
    if (isLeadership) return selectedClass.subjects;
    return selectedClass.subjects.filter((s) => s.teacher && s.teacher.user._id === user._id);
  }, [selectedClass, isLeadership, user]);

  const classYear = selectedClass ? academicYears.find((y) => y._id === selectedClass.academicYearId) : null;

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      await assessmentApi.create(form);
      setCreateOpen(false);
      setForm(emptyForm);
      loadAssessments();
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
        <p className="text-sm text-fg-muted">Exams, tests, coursework and quizzes.</p>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New assessment
        </Button>
      </div>

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No assessments yet — create your first one above."
          columns={[
            { key: "name", header: "Name", render: (r) => (
              <button onClick={() => setEnteringId(r._id)} className="font-medium text-fg hover:underline">
                {r.name}
              </button>
            ) },
            { key: "class", header: "Class", render: (r) => r.class.name },
            { key: "subject", header: "Subject", render: (r) => r.subject.name },
            { key: "term", header: "Term", render: (r) => r.termLabel },
            { key: "type", header: "Type", render: (r) => r.type },
            { key: "date", header: "Date", render: (r) => formatDay(r.date) },
            { key: "status", header: "Status", render: (r) => <AssessmentStatusBadge status={r.status} /> },
            { key: "maxScore", header: "Max score" },
          ]}
        />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New assessment" maxWidth="max-w-xl">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Class" name="classId" required value={form.classId}
              onChange={(e) => { onChange(e); setForm((f) => ({ ...f, subjectId: "", termId: "" })); }}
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

          <SelectField label="Term" name="termId" required value={form.termId} onChange={onChange} error={fieldErrors.termId} disabled={!classYear}>
            <option value="">Select...</option>
            {classYear?.terms.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </SelectField>
          {form.classId && !classYear?.terms.length && (
            <Alert type="error">This class's academic year has no terms yet — add one in Settings first.</Alert>
          )}

          <TextField label="Name" name="name" placeholder="e.g. Mid-Term Exam" required value={form.name} onChange={onChange} error={fieldErrors.name} />

          <div className="grid grid-cols-3 gap-3">
            <SelectField label="Type" name="type" value={form.type} onChange={onChange}>
              <option value="exam">Exam</option>
              <option value="test">Test</option>
              <option value="coursework">Coursework</option>
              <option value="quiz">Quiz</option>
            </SelectField>
            <TextField label="Max score" name="maxScore" type="number" min="1" value={form.maxScore} onChange={onChange} error={fieldErrors.maxScore} />
            <TextField label="Weight %" name="weight" type="number" min="0" value={form.weight} onChange={onChange} error={fieldErrors.weight} />
          </div>
          <p className="-mt-2 text-xs text-fg-subtle">
            Weight controls how much this counts toward the subject's term average — doesn't need
            to sum to 100 across all of a subject's assessments.
          </p>

          <TextField label="Date" name="date" type="date" value={form.date} onChange={onChange} error={fieldErrors.date} />

          <Button type="submit" loading={saving} className="w-full">Create assessment</Button>
        </form>
      </Modal>

      {enteringId && (
        <ResultsEntryModal assessmentId={enteringId} onClose={() => { setEnteringId(null); loadAssessments(); }} />
      )}
    </div>
  );
}
