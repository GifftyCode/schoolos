import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { studentApi } from "../../api/studentApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { SelectField } from "../ui/SelectField";
import { Alert } from "../ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

export function CreateInvoiceModal({ onClose, onCreated }) {
  const [feeStructures, setFeeStructures] = useState([]);
  const [feeStructureId, setFeeStructureId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentResults, setStudentResults] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [dueDate, setDueDate] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    financeApi.listFeeStructures({}).then(({ data }) => setFeeStructures(data.items));
  }, []);

  const onSearchStudents = async (e) => {
    e.preventDefault();
    if (!studentSearch.trim()) return;
    const { data } = await studentApi.list({ search: studentSearch, status: "active" });
    setStudentResults(data.items);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent) { setError("Select a student"); return; }
    if (!feeStructureId) { setError("Select a fee structure"); return; }
    setError("");
    setSaving(true);
    try {
      await financeApi.createInvoice({
        studentId: selectedStudent._id,
        feeStructureId,
        dueDate,
        discountAmount: discountAmount ? Number(discountAmount) : undefined,
        discountReason: discountReason || undefined,
      });
      onCreated();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New invoice" maxWidth="max-w-lg">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Alert type="error">{error}</Alert>

        <SelectField label="Fee structure" required value={feeStructureId} onChange={(e) => setFeeStructureId(e.target.value)}>
          <option value="">Select...</option>
          {feeStructures.map((f) => <option key={f._id} value={f._id}>{f.name}</option>)}
        </SelectField>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-navy-900">Student</span>
          {selectedStudent ? (
            <div className="flex items-center justify-between rounded-md border border-navy-100 px-3 py-2 text-sm">
              <span>{selectedStudent.user.firstName} {selectedStudent.user.lastName} ({selectedStudent.studentId})</span>
              <button type="button" onClick={() => setSelectedStudent(null)} className="text-navy-500 hover:text-red-600">Change</button>
            </div>
          ) : (
            <>
              <form onSubmit={onSearchStudents} className="flex gap-2">
                <TextField label="" placeholder="Search by name..." value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} className="flex-1" />
                <Button type="submit" variant="outline" className="self-start">Search</Button>
              </form>
              {studentResults.length > 0 && (
                <ul className="mt-2 divide-y divide-navy-100 rounded-md border border-navy-100">
                  {studentResults.map((s) => (
                    <li key={s._id}>
                      <button type="button" onClick={() => { setSelectedStudent(s); setStudentResults([]); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-navy-50">
                        {s.user.firstName} {s.user.lastName} ({s.studentId})
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <TextField label="Due date" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />

        <div className="grid grid-cols-2 gap-3">
          <TextField label="Discount amount (optional)" type="number" min="0" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
          <TextField label="Discount reason" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />
        </div>

        <Button type="submit" loading={saving} className="w-full">Create invoice</Button>
      </form>
    </Modal>
  );
}
