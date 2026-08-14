import { useEffect, useState, useCallback } from "react";
import { Plus } from "lucide-react";
import { classApi } from "../../api/classApi";
import { settingsApi } from "../../api/settingsApi";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { Alert } from "../../components/ui/Alert";
import { ClassDetailModal } from "../../components/dashboard/ClassDetailModal";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";

const emptyForm = { name: "", yearGroup: "", academicYearId: "", capacity: "" };

export default function ClassesPanel({ canManage, mineOnly = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [academicYears, setAcademicYears] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [openClassId, setOpenClassId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await classApi.list(mineOnly ? { mine: "true" } : {});
      setRows(data.items);
    } finally {
      setLoading(false);
    }
  }, [mineOnly]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!canManage) return;
    settingsApi.get().then(({ data }) => setAcademicYears(data.settings.academicYears));
  }, [canManage]);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      await classApi.create({ ...form, capacity: form.capacity || undefined });
      setCreateOpen(false);
      setForm(emptyForm);
      load();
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
      <div className="flex items-center justify-between py-4">
        <p className="text-sm text-navy-500">
          {mineOnly ? "Classes you teach or are the form tutor for." : "All classes across the school."}
        </p>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add class
          </Button>
        )}
      </div>

      <DataTable
        loading={loading}
        rows={rows}
        emptyMessage={mineOnly ? "You aren't assigned to any classes yet." : "No classes yet — add your first one above."}
        columns={[
          { key: "name", header: "Class", render: (r) => (
            <button onClick={() => setOpenClassId(r._id)} className="font-medium text-navy-900 hover:underline">
              {r.name}
            </button>
          ) },
          { key: "yearGroup", header: "Year group" },
          { key: "academicYearLabel", header: "Academic year" },
          { key: "classTeacher", header: "Class teacher", render: (r) => r.classTeacher ? `${r.classTeacher.user.firstName} ${r.classTeacher.user.lastName}` : "—" },
          { key: "subjects", header: "Subjects", render: (r) => r.subjects.length },
        ]}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add class">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>
          {academicYears.length === 0 ? (
            <Alert type="error">
              Add an academic year in Settings first — a class must belong to one.
            </Alert>
          ) : (
            <>
              <TextField label="Class name" name="name" placeholder="e.g. Year 9 Gold" required value={form.name} onChange={onChange} error={fieldErrors.name} />
              <TextField label="Year group" name="yearGroup" placeholder="e.g. Year 9" required value={form.yearGroup} onChange={onChange} error={fieldErrors.yearGroup} />
              <SelectField label="Academic year" name="academicYearId" required value={form.academicYearId} onChange={onChange} error={fieldErrors.academicYearId}>
                <option value="">Select...</option>
                {academicYears.map((y) => (
                  <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
                ))}
              </SelectField>
              <TextField label="Capacity (optional)" name="capacity" type="number" min="1" value={form.capacity} onChange={onChange} error={fieldErrors.capacity} />
              <Button type="submit" loading={saving} className="w-full">Create class</Button>
            </>
          )}
        </form>
      </Modal>

      {openClassId && (
        <ClassDetailModal classId={openClassId} canManage={canManage} onClose={() => { setOpenClassId(null); load(); }} />
      )}
    </div>
  );
}
