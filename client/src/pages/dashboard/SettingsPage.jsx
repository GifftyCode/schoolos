import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { settingsApi } from "../../api/settingsApi";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { Modal } from "../../components/ui/Modal";
import { getErrorMessage } from "../../utils/getErrorMessage";

export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearForm, setYearForm] = useState({ label: "", startDate: "", endDate: "" });
  const [yearError, setYearError] = useState("");

  const load = async () => {
    setLoading(true);
    const { data } = await settingsApi.get();
    setSettings(data.settings);
    setForm({
      schoolName: data.settings.schoolName,
      shortName: data.settings.shortName || "",
      address: data.settings.address || "",
      phone: data.settings.phone || "",
      email: data.settings.email || "",
      currency: data.settings.currency,
      studentEmailDomain: data.settings.studentEmailDomain || "",
      admissionsApplicationFee: data.settings.admissionsApplicationFee ?? 0,
    });
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ type: "", text: "" });
    try {
      const { data } = await settingsApi.update(form);
      setSettings(data.settings);
      setMessage({ type: "success", text: "Settings saved" });
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const onCreateYear = async (e) => {
    e.preventDefault();
    setYearError("");
    try {
      const { data } = await settingsApi.createAcademicYear(yearForm);
      setSettings(data.settings);
      setYearModalOpen(false);
      setYearForm({ label: "", startDate: "", endDate: "" });
    } catch (err) {
      setYearError(getErrorMessage(err));
    }
  };

  const activateYear = async (yearId) => {
    const { data } = await settingsApi.activateAcademicYear(yearId);
    setSettings(data.settings);
  };

  if (loading || !form) {
    return <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />;
  }

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="font-display text-2xl text-navy-900">School settings</h1>
        <p className="mt-1 text-sm text-navy-500">Core information used across the whole platform.</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-navy-100 bg-white p-6">
        {message.text && <Alert type={message.type}>{message.text}</Alert>}
        <TextField label="School name" value={form.schoolName} onChange={(e) => setForm({ ...form, schoolName: e.target.value })} required />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Short name" placeholder="e.g. IHIS" value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} />
          <TextField label="Currency (ISO code)" placeholder="NGN" maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
        </div>
        <TextField label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <TextField
          label="Student email domain"
          placeholder="students.ivoryhall.edu"
          value={form.studentEmailDomain}
          onChange={(e) => setForm({ ...form, studentEmailDomain: e.target.value })}
        />
        <p className="-mt-2 text-xs text-navy-400">
          Used to auto-generate a login email for students enrolled without one
          (e.g. john.doe.stu0012@{form.studentEmailDomain || "yourdomain.edu"}).
        </p>
        <TextField
          label={`Admissions application fee (${form.currency})`}
          type="number" min="0"
          value={form.admissionsApplicationFee}
          onChange={(e) => setForm({ ...form, admissionsApplicationFee: e.target.value })}
        />
        <p className="-mt-2 text-xs text-navy-400">
          Charged per application. No payment gateway is connected yet, so
          admissions staff mark this paid manually once received.
        </p>
        <Button type="submit" loading={saving}>Save changes</Button>
      </form>

      <div className="rounded-lg border border-navy-100 bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg text-navy-900">Academic years</h2>
          <Button variant="outline" onClick={() => setYearModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add year
          </Button>
        </div>

        {settings.academicYears.length === 0 ? (
          <p className="mt-4 text-sm text-navy-500">
            No academic years yet. Add one to start assigning terms, classes and results.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-navy-100">
            {settings.academicYears.map((y) => (
              <li key={y._id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-navy-900">
                    {y.label} {y.isCurrent && <span className="ml-2 rounded-full bg-champagne-400/20 px-2 py-0.5 text-xs text-champagne-600">Current</span>}
                  </p>
                  <p className="text-xs text-navy-500">
                    {new Date(y.startDate).toLocaleDateString()} – {new Date(y.endDate).toLocaleDateString()} · {y.terms.length} term(s)
                  </p>
                </div>
                {!y.isCurrent && (
                  <Button variant="ghost" onClick={() => activateYear(y._id)}>Set as current</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={yearModalOpen} onClose={() => setYearModalOpen(false)} title="Add academic year">
        <form onSubmit={onCreateYear} className="space-y-4">
          <Alert type="error">{yearError}</Alert>
          <TextField label="Label" placeholder="2026/2027" required value={yearForm.label} onChange={(e) => setYearForm({ ...yearForm, label: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Start date" type="date" required value={yearForm.startDate} onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })} />
            <TextField label="End date" type="date" required value={yearForm.endDate} onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Add academic year</Button>
        </form>
      </Modal>
    </div>
  );
}
