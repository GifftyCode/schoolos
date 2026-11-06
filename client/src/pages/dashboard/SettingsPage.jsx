import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { settingsApi } from "../../api/settingsApi";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { Modal } from "../../components/ui/Modal";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { SelectField } from "../../components/ui/SelectField";
import { GRADING_PRESETS, checkBands } from "@/features/exams/gradingPresets";
import { getRegion } from "@/lib/region";
import { formatDay } from "@/lib/format";

export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearForm, setYearForm] = useState({ label: "", startDate: "", endDate: "" });
  const [yearError, setYearError] = useState("");
  const [termModalYearId, setTermModalYearId] = useState(null); // which year's "Add term" modal is open
  const [termForm, setTermForm] = useState({ name: "", startDate: "", endDate: "" });
  const [termError, setTermError] = useState("");
  const [savingTerm, setSavingTerm] = useState(false);
  const [gradingBands, setGradingBands] = useState([]);
  const [gradingError, setGradingError] = useState("");
  const [savingGrading, setSavingGrading] = useState(false);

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
    setGradingBands(data.settings.gradingBands);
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

  const onCreateTerm = async (e) => {
    e.preventDefault();
    setTermError("");
    setSavingTerm(true);
    try {
      const { data } = await settingsApi.addTerm(termModalYearId, termForm);
      setSettings(data.settings);
      setTermModalYearId(null);
      setTermForm({ name: "", startDate: "", endDate: "" });
    } catch (err) {
      setTermError(getErrorMessage(err));
    } finally {
      setSavingTerm(false);
    }
  };

  const bandsProblem = gradingBands.length ? checkBands(gradingBands.map((b) => ({ ...b, minScore: Number(b.minScore), maxScore: Number(b.maxScore) }))) : null;
  const updateBand = (index, field, value) =>
    setGradingBands((bands) => bands.map((b, i) => (i === index ? { ...b, [field]: value } : b)));

  const addBand = () =>
    setGradingBands((bands) => [...bands, { grade: "", minScore: 0, maxScore: 0, remark: "" }]);

  const removeBand = (index) =>
    setGradingBands((bands) => bands.filter((_, i) => i !== index));

  const saveGradingBands = async () => {
    setGradingError("");
    setSavingGrading(true);
    try {
      const payload = gradingBands.map((b) => ({
        grade: b.grade, remark: b.remark || undefined,
        minScore: Number(b.minScore), maxScore: Number(b.maxScore),
      }));
      const { data } = await settingsApi.updateGradingBands(payload);
      setSettings(data.settings);
      setGradingBands(data.settings.gradingBands);
    } catch (err) {
      setGradingError(getErrorMessage(err));
    } finally {
      setSavingGrading(false);
    }
  };

  if (loading || !form) {
    return <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />;
  }

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="font-display text-3xl font-medium tracking-tight text-fg">School settings</h1>
        <p className="mt-1 text-sm text-fg-muted">Core information used across the whole platform.</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-line bg-surface shadow-soft p-6">
        {message.text && <Alert type={message.type}>{message.text}</Alert>}
        <TextField label="School name" value={form.schoolName} onChange={(e) => setForm({ ...form, schoolName: e.target.value })} required />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Short name" placeholder="e.g. IHIS" value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} />
          <TextField label="Currency (ISO code)" placeholder={getRegion().currency} maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
        </div>
        <p className="-mt-1 rounded-control bg-sunken/60 px-3 py-2 text-xs text-fg-muted" data-testid="region-note">
          Region: {getRegion().countryName}, {getRegion().timezone}. Dates read like {formatDay(new Date())}, and phone numbers are checked as {getRegion().dial ? `+${getRegion().dial}` : "international"} numbers. This is set when the system is installed; ask whoever manages your hosting to change it.
        </p>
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
        <p className="-mt-2 text-xs text-fg-subtle">
          Used to auto-generate a login email for students enrolled without one
          (e.g. john.doe.stu0012@{form.studentEmailDomain || "yourdomain.edu"}).
        </p>
        <TextField
          label={`Admissions application fee (${form.currency})`}
          type="number" min="0"
          value={form.admissionsApplicationFee}
          onChange={(e) => setForm({ ...form, admissionsApplicationFee: e.target.value })}
        />
        <p className="-mt-2 text-xs text-fg-subtle">
          Charged per application. No payment gateway is connected yet, so
          admissions staff mark this paid manually once received.
        </p>
        <Button type="submit" loading={saving}>Save changes</Button>
      </form>

      <div className="rounded-card border border-line bg-surface shadow-soft p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-medium text-fg">Academic years</h2>
          <Button variant="outline" onClick={() => setYearModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add year
          </Button>
        </div>

        {settings.academicYears.length === 0 ? (
          <p className="mt-4 text-sm text-fg-muted">
            No academic years yet. Add one to start assigning terms, classes and results.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {settings.academicYears.map((y) => (
              <li key={y._id} className="py-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-fg">
                      {y.label} {y.isCurrent && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-strong">Current</span>}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {formatDay(y.startDate)} – {formatDay(y.endDate)} · {y.terms.length} term(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={() => setTermModalYearId(y._id)}>
                      <Plus className="h-4 w-4" /> Add term
                    </Button>
                    {!y.isCurrent && (
                      <Button variant="ghost" onClick={() => activateYear(y._id)}>Set as current</Button>
                    )}
                  </div>
                </div>

                {y.terms.length > 0 && (
                  <ul className="mt-2 space-y-1 pl-1">
                    {y.terms.map((t) => (
                      <li key={t._id} className="text-xs text-fg-muted">
                        <span className="font-medium text-fg">{t.name}</span> — {formatDay(t.startDate)} to {formatDay(t.endDate)}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-card border border-line bg-surface shadow-soft p-6">
        <h2 className="font-display text-lg font-medium text-fg">Grading system</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Every grade shown anywhere in the platform — Results, Report Cards — is computed
          from these bands. Nothing is hardcoded; change them here and it applies everywhere immediately.
        </p>

        {gradingError && <div className="mt-3"><Alert type="error">{gradingError}</Alert></div>}

        <div className="mt-4 rounded-control border border-line bg-sunken/50 p-4">
          <SelectField
            label="Start from a standard scale"
            value=""
            onChange={(e) => {
              const preset = GRADING_PRESETS.find((p) => p.id === e.target.value);
              if (!preset) return;
              if (window.confirm(`Replace the grades below with ${preset.label}? Nothing is saved until you press "Save grading system".`)) {
                setGradingBands(preset.bands.map((band) => ({ ...band })));
              }
            }}
            hint="Pick a scale as a starting point, then adjust the boundaries to match your school."
          >
            <option value="">Choose a scale…</option>
            {GRADING_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </SelectField>
          {bandsProblem && <p className="mt-3 text-sm font-medium text-warning" role="status">Check your grades: {bandsProblem}</p>}
        </div>

        <div className="mt-4 space-y-2">
          <div className="grid grid-cols-[4rem_5rem_5rem_1fr_auto] gap-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            <span>Grade</span>
            <span>Min %</span>
            <span>Max %</span>
            <span>Remark</span>
            <span />
          </div>
          {gradingBands.map((band, i) => (
            <div key={i} className="grid grid-cols-[4rem_5rem_5rem_1fr_auto] items-center gap-2">
              <input
                aria-label={`Grade ${i + 1}: letter`}
                value={band.grade}
                onChange={(e) => updateBand(i, "grade", e.target.value)}
                className="w-full rounded-md border border-line px-2 py-1.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
              />
              <input
                aria-label={`Grade ${i + 1}: lowest percentage`}
                type="number" min="0" max="100" value={band.minScore}
                onChange={(e) => updateBand(i, "minScore", e.target.value)}
                className="w-full rounded-md border border-line px-2 py-1.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
              />
              <input
                aria-label={`Grade ${i + 1}: highest percentage`}
                type="number" min="0" max="100" value={band.maxScore}
                onChange={(e) => updateBand(i, "maxScore", e.target.value)}
                className="w-full rounded-md border border-line px-2 py-1.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
              />
              <input
                aria-label={`Grade ${i + 1}: remark`}
                value={band.remark || ""}
                onChange={(e) => updateBand(i, "remark", e.target.value)}
                placeholder="e.g. Excellent"
                className="w-full rounded-md border border-line px-2 py-1.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
              />
              <button type="button" onClick={() => removeBand(i)} className="text-fg-subtle hover:text-danger" aria-label={`Remove grade ${i + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Button variant="outline" onClick={addBand}>
            <Plus className="h-4 w-4" /> Add band
          </Button>
          <Button onClick={saveGradingBands} loading={savingGrading}>Save grading system</Button>
        </div>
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

      <Modal open={Boolean(termModalYearId)} onClose={() => setTermModalYearId(null)} title="Add term">
        <form onSubmit={onCreateTerm} className="space-y-4">
          <Alert type="error">{termError}</Alert>
          <TextField label="Term name" placeholder="Term 1" required value={termForm.name} onChange={(e) => setTermForm({ ...termForm, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Start date" type="date" required value={termForm.startDate} onChange={(e) => setTermForm({ ...termForm, startDate: e.target.value })} />
            <TextField label="End date" type="date" required value={termForm.endDate} onChange={(e) => setTermForm({ ...termForm, endDate: e.target.value })} />
          </div>
          <p className="-mt-2 text-xs text-fg-subtle">
            These dates matter — Attendance summaries on report cards use a term's exact
            start/end dates, so set them to match the real school calendar.
          </p>
          <Button type="submit" loading={savingTerm} className="w-full">Add term</Button>
        </form>
      </Modal>
    </div>
  );
}
