import { useEffect, useState, useCallback } from "react";
import { classApi } from "../../api/classApi";
import { attendanceApi } from "../../api/attendanceApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { SelectField } from "../../components/ui/SelectField";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

const STATUSES = [
  { value: "present", label: "Present", active: "bg-emerald-100 text-emerald-700 border-emerald-300" },
  { value: "late", label: "Late", active: "bg-amber-100 text-amber-700 border-amber-300" },
  { value: "absent", label: "Absent", active: "bg-red-100 text-red-700 border-red-300" },
  { value: "excused", label: "Excused", active: "bg-navy-200 text-navy-700 border-navy-300" },
];

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function MarkAttendancePanel() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [sheet, setSheet] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  useEffect(() => {
    // Deliberately "classTeacher", not "true" — the attendance register
    // belongs to the class teacher only, not every subject teacher who
    // has a period in the class. See server/utils/studentAccess.js.
    classApi.list(isLeadership ? {} : { mine: "classTeacher" }).then(({ data }) => {
      setClasses(data.items);
      if (data.items.length === 1) setClassId(data.items[0]._id);
    });
  }, [isLeadership]);

  const loadSheet = useCallback(async () => {
    if (!classId || !date) return;
    setLoading(true);
    setMessage({ type: "", text: "" });
    try {
      const { data } = await attendanceApi.getSheet(classId, date);
      setSheet(data.sheet);
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err) });
      setSheet([]);
    } finally {
      setLoading(false);
    }
  }, [classId, date]);

  useEffect(() => { loadSheet(); }, [loadSheet]);

  const setStatus = (studentId, status) =>
    setSheet((s) => s.map((row) => (row.studentId === studentId ? { ...row, status } : row)));
  const setRemarks = (studentId, remarks) =>
    setSheet((s) => s.map((row) => (row.studentId === studentId ? { ...row, remarks } : row)));
  const markAllPresent = () => setSheet((s) => s.map((row) => ({ ...row, status: "present" })));

  const onSave = async () => {
    const unmarked = sheet.filter((r) => !r.status);
    if (unmarked.length > 0) {
      setMessage({ type: "error", text: `${unmarked.length} student(s) are still unmarked.` });
      return;
    }
    setSaving(true);
    setMessage({ type: "", text: "" });
    try {
      await attendanceApi.mark({
        classId,
        date,
        entries: sheet.map((r) => ({ studentId: r.studentId, status: r.status, remarks: r.remarks })),
      });
      setMessage({ type: "success", text: "Attendance saved" });
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-900">Attendance</h1>
      <p className="mt-1 text-sm text-navy-500">Mark daily attendance for a class.</p>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <SelectField label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} className="w-56">
          <option value="">Select a class...</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </SelectField>
        <TextField
          label="Date"
          type="date"
          value={date}
          max={todayISO()}
          onChange={(e) => setDate(e.target.value)}
          className="w-44"
        />
        {sheet.length > 0 && (
          <Button variant="outline" onClick={markAllPresent}>Mark all present</Button>
        )}
      </div>

      {message.text && (
        <div className="mt-4"><Alert type={message.type}>{message.text}</Alert></div>
      )}

      {!classId ? (
        <p className="mt-8 text-sm text-navy-500">
          {classes.length === 0
            ? "You're not the class (form) teacher for any class, so there's no daily register for you to mark here. If you teach a subject in a class, its class teacher marks that register."
            : "Select a class to begin."}
        </p>
      ) : loading ? (
        <div className="mt-8 h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      ) : sheet.length === 0 ? (
        <p className="mt-8 text-sm text-navy-500">This class has no active students yet.</p>
      ) : (
        <div className="mt-6 overflow-hidden rounded-lg border border-navy-100 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-navy-100 text-sm">
              <thead className="bg-navy-50/60">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Student</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {sheet.map((row) => (
                  <tr key={row.studentId}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-navy-900">{row.name}</p>
                      <p className="text-xs text-navy-400">{row.studentCode}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {STATUSES.map((s) => (
                          <button
                            key={s.value}
                            type="button"
                            onClick={() => setStatus(row.studentId, s.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              row.status === s.value ? s.active : "border-navy-100 text-navy-400 hover:border-navy-300"
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        value={row.remarks || ""}
                        onChange={(e) => setRemarks(row.studentId, e.target.value)}
                        placeholder="Optional"
                        className="w-full min-w-[10rem] rounded-md border border-navy-100 px-2.5 py-1.5 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-navy-100 px-4 py-3">
            <Button onClick={onSave} loading={saving}>Save attendance</Button>
          </div>
        </div>
      )}
    </div>
  );
}
