import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Plus, Copy, Check } from "lucide-react";
import { studentApi } from "../../api/studentApi";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { Alert } from "../../components/ui/Alert";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";

// Maps a zod path like "guardians.0.email" (nested, from the API) back to
// this form's flat field name "guardianEmail" (the form isn't itself an
// array of guardians — it only ever submits one — so index 0 always maps
// to the single guardian* fields).
const GUARDIAN_FIELD_MAP = {
  firstName: "guardianFirstName",
  lastName: "guardianLastName",
  email: "guardianEmail",
  phone: "guardianPhone",
  relationship: "guardianRelationship",
};

function mapFieldErrors(raw) {
  const mapped = {};
  for (const [key, message] of Object.entries(raw)) {
    const guardianMatch = key.match(/^guardians\.\d+\.(.+)$/);
    if (guardianMatch) {
      const mappedKey = GUARDIAN_FIELD_MAP[guardianMatch[1]];
      if (mappedKey) mapped[mappedKey] = message;
    } else {
      mapped[key] = message;
    }
  }
  return mapped;
}

const emptyForm = {
  firstName: "", lastName: "", email: "", dateOfBirth: "", gender: "male",
  nationality: "", yearGroup: "", boardingStatus: "day",
  guardianFirstName: "", guardianLastName: "", guardianEmail: "", guardianPhone: "", guardianRelationship: "Parent",
};

export default function StudentsPage() {
  const { user } = useAuth();
  const canEnroll = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ADMISSIONS_OFFICER].includes(user?.role);
  const isTeacher = user?.role === ROLES.TEACHER;

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newCredentials, setNewCredentials] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await studentApi.list({ search: search || undefined });
      setRows(data.items);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email.trim() || undefined,
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        nationality: form.nationality || undefined,
        yearGroup: form.yearGroup || undefined,
        boardingStatus: form.boardingStatus,
        guardians: [{
          firstName: form.guardianFirstName,
          lastName: form.guardianLastName,
          email: form.guardianEmail,
          phone: form.guardianPhone || undefined,
          relationship: form.guardianRelationship,
          isPrimary: true,
        }],
      };
      const { data } = await studentApi.create(payload);
      setCreateOpen(false);
      setForm(emptyForm);
      setNewCredentials({
        studentName: `${data.student.user.firstName} ${data.student.user.lastName}`,
        credentials: data.credentials,
      });
      load();
    } catch (err) {
      const rawFields = parseFieldErrors(err);
      if (Object.keys(rawFields).length > 0) {
        setFieldErrors(mapFieldErrors(rawFields));
        setFormError("Please fix the highlighted field(s) below.");
      } else {
        // Non-validation errors (e.g. "this email already exists as an admin,
        // cannot also be a parent") come back as a plain message, not a
        // per-field detail — show it as-is, it's already specific.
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
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{isTeacher ? "My Students" : "Students"}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {isTeacher
              ? "Students in the classes you teach."
              : "Enrolled students and their guardians."}
          </p>
        </div>
        {canEnroll && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Enroll student
          </Button>
        )}
      </div>

      <div className="mt-6 max-w-xs">
        <TextField
          label="Search"
          placeholder="Name, email or Student ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="mt-4">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No students enrolled yet — enroll your first one above."
          columns={[
            { key: "studentId", header: "Student ID" },
            { key: "name", header: "Name", render: (r) => (
              <Link to={`/dashboard/students/${r._id}`} className="font-medium text-fg underline-offset-4 hover:text-accent-strong hover:underline">
                {r.user.firstName} {r.user.lastName}
              </Link>
            ) },
            { key: "yearGroup", header: "Year group", render: (r) => r.yearGroup || "—" },
            { key: "boarding", header: "Boarding", render: (r) => (r.boardingStatus === "boarding" ? "Boarding" : "Day") },
            { key: "email", header: "Email", render: (r) => r.user.email },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Enroll student" maxWidth="max-w-xl">
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <Alert type="error">{formError}</Alert>

          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Student details</legend>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="First name" name="firstName" required value={form.firstName} onChange={onChange} error={fieldErrors.firstName} />
              <TextField label="Last name" name="lastName" required value={form.lastName} onChange={onChange} error={fieldErrors.lastName} />
            </div>
            <TextField
              label="Student email (optional)"
              name="email"
              type="email"
              placeholder="Leave blank to auto-generate a school email"
              value={form.email}
              onChange={onChange}
              error={fieldErrors.email}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Date of birth" name="dateOfBirth" type="date" required value={form.dateOfBirth} onChange={onChange} error={fieldErrors.dateOfBirth} />
              <SelectField label="Gender" name="gender" value={form.gender} onChange={onChange} error={fieldErrors.gender}>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </SelectField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Year group" name="yearGroup" placeholder="e.g. Year 9" value={form.yearGroup} onChange={onChange} error={fieldErrors.yearGroup} />
              <SelectField label="Boarding status" name="boardingStatus" value={form.boardingStatus} onChange={onChange} error={fieldErrors.boardingStatus}>
                <option value="day">Day</option>
                <option value="boarding">Boarding</option>
              </SelectField>
            </div>
            <TextField label="Nationality" name="nationality" value={form.nationality} onChange={onChange} error={fieldErrors.nationality} />
          </fieldset>

          <fieldset className="space-y-4 border-t border-line pt-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Primary guardian</legend>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="First name" name="guardianFirstName" required value={form.guardianFirstName} onChange={onChange} error={fieldErrors.guardianFirstName} />
              <TextField label="Last name" name="guardianLastName" required value={form.guardianLastName} onChange={onChange} error={fieldErrors.guardianLastName} />
            </div>
            <TextField label="Guardian email" name="guardianEmail" type="email" required value={form.guardianEmail} onChange={onChange} error={fieldErrors.guardianEmail} />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Phone" name="guardianPhone" type="tel" value={form.guardianPhone} onChange={onChange} error={fieldErrors.guardianPhone} />
              <TextField
                label="Relationship to student"
                name="guardianRelationship"
                placeholder="Mother, Father, Aunt, Legal guardian..."
                value={form.guardianRelationship}
                onChange={onChange}
                error={fieldErrors.guardianRelationship}
              />
            </div>
            <p className="text-xs text-fg-subtle">
              "Guardian" doesn't have to mean parent — enter whatever relationship
              is accurate. If this email already belongs to an existing <strong>parent</strong>{" "}
              account, they'll be linked automatically instead of a duplicate being
              created. (If the email belongs to a staff/admin account instead, that
              can't double as a parent login — use a different email for the guardian.)
            </p>
          </fieldset>

          <Button type="submit" loading={saving} className="w-full">Enroll student</Button>
        </form>
      </Modal>

      <CredentialsModal data={newCredentials} onClose={() => setNewCredentials(null)} />
    </div>
  );
}

function CredentialsModal({ data, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!data) return null;

  const text = data.credentials
    .filter((c) => c.tempPassword)
    .map((c) => `${c.role === "student" ? "Student" : "Parent"} — Email: ${c.email} | Temp password: ${c.tempPassword}`)
    .join("\n");

  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal open onClose={onClose} title="Enrollment complete">
      <p className="text-sm text-fg-muted">
        {data.studentName} is enrolled. If you left the student email blank, one was
        generated automatically — share the student's sign-in details directly; they
        are shown only once. New guardians are emailed an invitation to set their own
        password, and guardians already on the system were simply linked.
      </p>
      <div className="mt-4 space-y-3 rounded-md border border-line bg-sunken/50 p-4 text-sm">
        {data.credentials.map((c) => (
          <div key={c.email}>
            <p className="text-xs uppercase tracking-wide text-fg-muted">{c.role}</p>
            <p><span className="text-fg-muted">Email:</span> <span className="font-medium">{c.email}</span></p>
            {c.tempPassword ? (
              <p><span className="text-fg-muted">Temporary password:</span> <span className="font-mono font-medium">{c.tempPassword}</span></p>
            ) : (
              <p className="text-success">Invitation emailed — they will set their own password.</p>
            )}
          </div>
        ))}
      </div>
      <Button variant="outline" className="mt-4 w-full" onClick={copy}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy to clipboard"}
      </Button>
    </Modal>
  );
}
