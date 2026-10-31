import { useEffect, useState, useCallback } from "react";
import { Plus, Copy, Check } from "lucide-react";
import { staffApi } from "../../api/staffApi";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { Alert } from "../../components/ui/Alert";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { STAFF_ROLES, ROLE_LABELS } from "../../utils/roles";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";

const emptyForm = {
  firstName: "", lastName: "", email: "", phone: "",
  role: STAFF_ROLES[0], department: "", jobTitle: "", employmentType: "full_time",
};

export default function StaffPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newCredentials, setNewCredentials] = useState(null); // shown once after create

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await staffApi.list({ search: search || undefined });
      setRows(data.items);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 300); // debounce search
    return () => clearTimeout(t);
  }, [load]);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      const { data } = await staffApi.create(form);
      setCreateOpen(false);
      setForm(emptyForm);
      setNewCredentials({ name: `${data.staff.user.firstName} ${data.staff.user.lastName}`, email: data.staff.user.email, tempPassword: data.tempPassword, invited: data.invited });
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Staff</h1>
          <p className="mt-1 text-sm text-fg-muted">Teachers, administrators and support staff.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Add staff
        </Button>
      </div>

      <div className="mt-6 max-w-xs">
        <TextField
          label="Search"
          placeholder="Name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="mt-4">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No staff members yet — add your first one above."
          columns={[
            { key: "staffId", header: "Staff ID" },
            { key: "name", header: "Name", render: (r) => `${r.user.firstName} ${r.user.lastName}` },
            { key: "role", header: "Role", render: (r) => ROLE_LABELS[r.user.role] },
            { key: "department", header: "Department", render: (r) => r.department || "—" },
            { key: "email", header: "Email", render: (r) => r.user.email },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add staff member">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="First name" name="firstName" required value={form.firstName} onChange={onChange} error={fieldErrors.firstName} />
            <TextField label="Last name" name="lastName" required value={form.lastName} onChange={onChange} error={fieldErrors.lastName} />
          </div>
          <TextField label="Email address" name="email" type="email" required value={form.email} onChange={onChange} error={fieldErrors.email} />
          <TextField label="Phone" name="phone" type="tel" value={form.phone} onChange={onChange} error={fieldErrors.phone} />
          <SelectField label="Role" name="role" value={form.role} onChange={onChange} error={fieldErrors.role}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Department" name="department" value={form.department} onChange={onChange} error={fieldErrors.department} />
            <TextField label="Job title" name="jobTitle" value={form.jobTitle} onChange={onChange} error={fieldErrors.jobTitle} />
          </div>
          <SelectField label="Employment type" name="employmentType" value={form.employmentType} onChange={onChange}>
            <option value="full_time">Full time</option>
            <option value="part_time">Part time</option>
            <option value="contract">Contract</option>
          </SelectField>
          <Button type="submit" loading={saving} className="w-full">Create account</Button>
        </form>
      </Modal>

      <CredentialsModal credentials={newCredentials} onClose={() => setNewCredentials(null)} />
    </div>
  );
}

function CredentialsModal({ credentials, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!credentials) return null;

  const copy = () => {
    navigator.clipboard.writeText(`Email: ${credentials.email}\nTemporary password: ${credentials.tempPassword}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (credentials.invited) {
    return (
      <Modal open onClose={onClose} title="Invitation sent">
        <p className="text-sm text-fg-muted">
          {credentials.name}'s account is ready. We emailed an invitation to{" "}
          <span className="font-medium">{credentials.email}</span> so they can set their own
          password. The link is valid for 7 days.
        </p>
        <Button className="mt-4 w-full" onClick={onClose}>Done</Button>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Account created">
      <p className="text-sm text-fg-muted">
        {credentials.name}'s account is ready, but the invitation email could not be sent
        (email isn't configured or delivery failed). Share these sign-in details with them
        directly — this is shown only once.
      </p>
      <div className="mt-4 space-y-2 rounded-md border border-line bg-sunken/50 p-4 text-sm">
        <div><span className="text-fg-muted">Email:</span> <span className="font-medium">{credentials.email}</span></div>
        <div><span className="text-fg-muted">Temporary password:</span> <span className="font-mono font-medium">{credentials.tempPassword}</span></div>
      </div>
      <Button variant="outline" className="mt-4 w-full" onClick={copy}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy to clipboard"}
      </Button>
    </Modal>
  );
}
