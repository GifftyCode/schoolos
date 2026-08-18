import { useEffect, useState, useCallback, useMemo } from "react";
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

export default function SubjectAttendancePanel() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [sheet, setSheet] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  useEffect(() => {
    // Broad "mine=true" here on purpose (class teacher OR subject teacher) —
    // this screen is about the subjects a teacher takes, which can be in
    // classes they don't form-teach at all.
    classApi.list(isLeadership ? {} : { mine: "true" }).then(({ data }) => {
      setClasses(data.items);
    });
  }, [isLeadership]);

  const selectedClass = classes.find((c) => c._id === classId);

  // Subjects available to pick: for leadership, every subject on the class;
  // for a teacher, only the subject(s) THEY are assigned within that class —
  // not their colleagues' subjects in the same class.
  const availableSubjects = useMemo(() => {
    if (!selectedClass) return [];
    if (isLeadership) return selectedClass.subjects;
    return selectedClass.subjects.filter((s) => s.teacher && s.teacher.user._id === user._id);
  }, [selectedClass, isLeadership, user]);

  useEffect(() => {
    setSubjectId("");
    setSheet([]);
  }, [classId]);

  const loadSheet = useCallback(async () => {
    if (!classId || !subjectId || !date) return;
    setLoading(true);
    setMessage({ type: "", text: "" });
    try {
      const { data } = await attendanceApi.getSubjectSheet(classId, subjectId, date);
      setSheet(data.sheet);
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err) });
      setSheet([]);
    } finally {
      setLoading(false);
    }
  }, [classId, subjectId, date]);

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
      await attendanceApi.markSubject({
        classId, subjectId, date,
        entries: sheet.map((r) => ({ studentId: r.studentId, status: r.status, remarks: r.remarks })),
      });
      setMessage({ type: "success", text: "Subject attendance saved" });
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <p className="text-sm text-navy-500">
        Mark whether each student attended a specific subject today — separate from the
        daily register, so a student present at register but missing from a subject
        shows up as a discrepancy on their attendance history.
      </p>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <SelectField label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} className="w-56">
          <option value="">Select a class...</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </SelectField>
        <SelectField
          label="Subject"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="w-56"
          disabled={!classId}
        >
          <option value="">Select a subject...</option>
          {availableSubjects.map((s) => (
            <option key={s.subject._id} value={s.subject._id}>{s.subject.name}</option>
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

      {classId && availableSubjects.length === 0 && (
        <p className="mt-4 text-sm text-navy-500">You don't teach any subject in this class.</p>
      )}

      {message.text && (
        <div className="mt-4"><Alert type={message.type}>{message.text}</Alert></div>
      )}

      {!subjectId ? (
        <p className="mt-8 text-sm text-navy-500">
          {classes.length === 0 ? "You have no classes to mark subject attendance for yet." : "Select a class and subject to begin."}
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
            <Button onClick={onSave} loading={saving}>Save subject attendance</Button>
          </div>
        </div>
      )}
    </div>
  );
}
