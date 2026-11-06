import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { financeApi } from "../../api/financeApi";
import { settingsApi } from "../../api/settingsApi";
import { DataTable } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { parseFieldErrors } from "../../utils/parseFieldErrors";
import { formatCurrency } from "@/lib/format";
import { getRegion } from "@/lib/region";

const emptyItem = { name: "", category: "tuition", amount: "" };
const emptyForm = { name: "", academicYearId: "", termId: "", yearGroup: "", boardingStatus: "both", items: [{ ...emptyItem }] };

export default function FeeStructuresPanel({ canManage }) {
  const [academicYears, setAcademicYears] = useState([]);
  const [currency, setCurrency] = useState(() => getRegion().currency);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    financeApi.listFeeStructures({}).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  };

  useEffect(() => {
    settingsApi.get().then(({ data }) => {
      setAcademicYears(data.settings.academicYears);
      setCurrency(data.settings.currency);
    });
    load();
  }, []);

  const selectedYear = academicYears.find((y) => y._id === form.academicYearId);
  const total = form.items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const updateItem = (i, field, value) =>
    setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, [field]: value } : it)) }));
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, { ...emptyItem }] }));
  const removeItem = (i) => setForm((f) => ({ ...f, items: f.items.filter((_, idx) => idx !== i) }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    setSaving(true);
    try {
      await financeApi.createFeeStructure({
        ...form,
        items: form.items.map((i) => ({ ...i, amount: Number(i.amount) })),
      });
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
        <p className="text-sm text-fg-muted">Reusable fee templates you can bulk-generate invoices from.</p>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New fee structure
          </Button>
        )}
      </div>

      <DataTable
        loading={loading}
        rows={rows}
        emptyMessage="No fee structures yet — create one above."
        columns={[
          { key: "name", header: "Name" },
          { key: "yearGroup", header: "Year group" },
          { key: "term", header: "Term", render: (r) => `${r.academicYearLabel}, ${r.termLabel}` },
          { key: "boarding", header: "Applies to", render: (r) => r.boardingStatus === "both" ? "Day & boarding" : r.boardingStatus === "day" ? "Day only" : "Boarding only" },
          { key: "total", header: "Total", render: (r) => formatCurrency(r.totalAmount, currency) },
        ]}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New fee structure" maxWidth="max-w-xl">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{formError}</Alert>

          <TextField label="Name" name="name" placeholder="e.g. Year 9 Day - Term 1" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={fieldErrors.name} />

          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Academic year" required value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value, termId: "" })} error={fieldErrors.academicYearId}>
              <option value="">Select...</option>
              {academicYears.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}
            </SelectField>
            <SelectField label="Term" required value={form.termId} onChange={(e) => setForm({ ...form, termId: e.target.value })} error={fieldErrors.termId} disabled={!selectedYear}>
              <option value="">Select...</option>
              {selectedYear?.terms.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </SelectField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField label="Year group" placeholder="e.g. Year 9" required value={form.yearGroup} onChange={(e) => setForm({ ...form, yearGroup: e.target.value })} error={fieldErrors.yearGroup} />
            <SelectField label="Applies to" value={form.boardingStatus} onChange={(e) => setForm({ ...form, boardingStatus: e.target.value })}>
              <option value="both">Day & boarding</option>
              <option value="day">Day only</option>
              <option value="boarding">Boarding only</option>
            </SelectField>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-fg">Fee items</span>
            <div className="space-y-2">
              {form.items.map((item, i) => (
                <div key={i} className="flex items-end gap-2">
                  <input
                    placeholder="Item name" value={item.name} onChange={(e) => updateItem(i, "name", e.target.value)}
                    className="flex-1 rounded-md border border-line px-3 py-2 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
                  />
                  <select
                    value={item.category} onChange={(e) => updateItem(i, "category", e.target.value)}
                    className="rounded-md border border-line px-2 py-2 text-sm"
                  >
                    {["tuition", "boarding", "transport", "meals", "activity", "examination", "registration", "other"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    type="number" min="0" placeholder="Amount" value={item.amount} onChange={(e) => updateItem(i, "amount", e.target.value)}
                    className="w-28 rounded-md border border-line px-3 py-2 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
                  />
                  <button type="button" onClick={() => removeItem(i)} className="text-fg-subtle hover:text-danger">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" onClick={addItem} className="mt-2">
              <Plus className="h-4 w-4" /> Add item
            </Button>
          </div>

          <p className="text-sm font-medium text-fg">Total: {formatCurrency(total, currency)}</p>

          <Button type="submit" loading={saving} className="w-full">Create fee structure</Button>
        </form>
      </Modal>
    </div>
  );
}
