import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { studentApi } from "../../api/studentApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { SelectField } from "../ui/SelectField";
import { Alert } from "../ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

export function BulkGenerateModal({ onClose, onGenerated }) {
  const [feeStructures, setFeeStructures] = useState([]);
  const [feeStructureId, setFeeStructureId] = useState("");
  const [students, setStudents] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    financeApi.listFeeStructures({}).then(({ data }) => setFeeStructures(data.items));
  }, []);

  const selectedStructure = feeStructures.find((f) => f._id === feeStructureId);

  useEffect(() => {
    if (!selectedStructure) { setStudents([]); return; }
    studentApi.list({ yearGroup: selectedStructure.yearGroup, status: "active", limit: 200 }).then(({ data }) => {
      setStudents(data.items);
      setSelectedIds(new Set(data.items.map((s) => s._id)));
    });
  }, [selectedStructure]);

  const toggleStudent = (id) =>
    setSelectedIds((set) => {
      const next = new Set(set);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const onSubmit = async (e) => {
    e.preventDefault();
    if (selectedIds.size === 0) { setError("Select at least one student"); return; }
    setError("");
    setSaving(true);
    try {
      const { data } = await financeApi.generateBulkInvoices({
        feeStructureId, studentIds: Array.from(selectedIds), dueDate,
      });
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={() => { onClose(); if (result) onGenerated(); }} title="Bulk generate invoices" maxWidth="max-w-lg">
      {result ? (
        <div>
          <Alert type="success">
            {result.created} invoice(s) created{result.skipped.length ? `, ${result.skipped.length} skipped` : ""}.
          </Alert>
          {result.skipped.length > 0 && (
            <p className="mt-2 text-xs text-navy-500">
              Skipped students already had an invoice from this fee structure, or weren't found.
            </p>
          )}
          <Button className="mt-4 w-full" onClick={() => { onClose(); onGenerated(); }}>Done</Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Alert type="error">{error}</Alert>

          <SelectField label="Fee structure" required value={feeStructureId} onChange={(e) => setFeeStructureId(e.target.value)}>
            <option value="">Select...</option>
            {feeStructures.map((f) => <option key={f._id} value={f._id}>{f.name}</option>)}
          </SelectField>

          <TextField label="Due date" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />

          {selectedStructure && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium text-navy-900">
                  Students in {selectedStructure.yearGroup} ({selectedIds.size} of {students.length} selected)
                </span>
              </div>
              {students.length === 0 ? (
                <p className="text-sm text-navy-500">No active students found in this year group.</p>
              ) : (
                <ul className="max-h-56 divide-y divide-navy-100 overflow-y-auto rounded-md border border-navy-100">
                  {students.map((s) => (
                    <li key={s._id} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <input type="checkbox" checked={selectedIds.has(s._id)} onChange={() => toggleStudent(s._id)} />
                      <span>{s.user.firstName} {s.user.lastName} ({s.studentId})</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <Button type="submit" loading={saving} className="w-full" disabled={!selectedStructure}>
            Generate invoices
          </Button>
        </form>
      )}
    </Modal>
  );
}
