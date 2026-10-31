import { useEffect, useState, useCallback } from "react";
import { Plus } from "lucide-react";
import { subjectApi } from "../../api/subjectApi";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";

const emptyForm = { name: "", code: "", department: "", description: "" };

export default function SubjectsPanel({ canManage }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await subjectApi.list({});
      setRows(data.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      await subjectApi.create(form);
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
        <p className="text-sm text-fg-muted">Subjects taught across the school.</p>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add subject
          </Button>
        )}
      </div>

      <DataTable
        loading={loading}
        rows={rows}
        emptyMessage="No subjects yet — add your first one above."
        columns={[
          { key: "code", header: "Code" },
          { key: "name", header: "Name" },
          { key: "department", header: "Department", render: (r) => r.department || "—" },
        ]}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add subject">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>
          <TextField label="Subject name" name="name" required value={form.name} onChange={onChange} error={fieldErrors.name} />
          <TextField label="Code" name="code" placeholder="e.g. MTH" required value={form.code} onChange={onChange} error={fieldErrors.code} />
          <TextField label="Department" name="department" placeholder="e.g. Sciences" value={form.department} onChange={onChange} error={fieldErrors.department} />
          <TextField label="Description" name="description" value={form.description} onChange={onChange} error={fieldErrors.description} />
          <Button type="submit" loading={saving} className="w-full">Create subject</Button>
        </form>
      </Modal>
    </div>
  );
}
