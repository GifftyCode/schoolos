import { useEffect, useRef, useState, useCallback } from "react";
import { classApi } from "../../api/classApi";
import { attendanceApi } from "../../api/attendanceApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { SelectField } from "../../components/ui/SelectField";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { loadPack, cachedDailySheet } from "@/features/offline/store";
import { enqueue, isNetworkError } from "@/features/offline/sync";

const STATUSES = [
  { value: "present", label: "Present", active: "bg-success-soft text-success border-success/30" },
  { value: "late", label: "Late", active: "bg-warning-soft text-warning border-warning/30" },
  { value: "absent", label: "Absent", active: "bg-danger-soft text-danger border-danger/40" },
  { value: "excused", label: "Excused", active: "bg-sunken text-fg border-line-strong" },
];

// The school day as the teacher sees it (their local date), the same one the lessons tab and the saved class lists use.
const todayISO = () => new Date().toLocaleDateString("en-CA");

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
  const [usingSaved, setUsingSaved] = useState(false); // the class list came from this device, not the server
  const baseline = useRef(new Map()); // what each student's mark was when the register was opened

  useEffect(() => {
    // Deliberately "classTeacher", not "true" — the attendance register
    // belongs to the class teacher only, not every subject teacher who
    // has a period in the class. See server/utils/studentAccess.js.
    classApi.list(isLeadership ? {} : { mine: "classTeacher" }).then(({ data }) => {
      setClasses(data.items);
      if (data.items.length === 1) setClassId(data.items[0]._id);
    }).catch(async (err) => {
      // No signal: offer the classes saved on this device earlier today.
      const pack = isNetworkError(err) && user ? await loadPack(user._id) : null;
      if (!pack) return;
      const saved = pack.classes.map((c) => ({ _id: c.classId, name: c.className }));
      setClasses(saved);
      if (saved.length === 1) setClassId(saved[0]._id);
    });
  }, [isLeadership]);

  const loadSheet = useCallback(async () => {
    if (!classId || !date) return;
    setLoading(true);
    setMessage({ type: "", text: "" });
    setUsingSaved(false);
    try {
      const { data } = await attendanceApi.getSheet(classId, date);
      setSheet(data.sheet);
      baseline.current = new Map(data.sheet.map((r) => [r.studentId, r.status]));
    } catch (err) {
      const saved = isNetworkError(err) && user ? await cachedDailySheet(user._id, classId, date) : null;
      if (saved) {
        setSheet(saved.map((r) => ({ ...r })));
        baseline.current = new Map(saved.map((r) => [r.studentId, r.status]));
        setUsingSaved(true);
      } else {
        setMessage({ type: "error", text: getErrorMessage(err) });
        setSheet([]);
      }
    } finally {
      setLoading(false);
    }
  }, [classId, date, user]);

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
      if (!navigator.onLine) throw Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
      await attendanceApi.mark({
        classId,
        date,
        entries: sheet.map((r) => ({ studentId: r.studentId, status: r.status, remarks: r.remarks })),
      });
      setMessage({ type: "success", text: "Attendance saved" });
    } catch (err) {
      if (user && isNetworkError(err)) {
        // No signal: keep the register safely on this device. It's sent automatically when the connection returns.
        const className = classes.find((c) => c._id === classId)?.name ?? "Class";
        await enqueue({
          userId: user._id, kind: "daily", ref: { classId, date }, label: `Daily register · ${className}`, sub: "Morning register",
          entries: sheet.map((r) => ({ studentId: r.studentId, name: r.name, status: r.status, remarks: r.remarks, baseline: baseline.current.get(r.studentId) ?? null })),
        });
        setMessage({ type: "success", text: "Saved on this device. It will be sent when you're back online." });
      } else setMessage({ type: "error", text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <p className="text-sm text-fg-muted">Mark daily attendance for a class.</p>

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

      {usingSaved && (
        <div className="mt-4"><Alert type="info">You're offline. This is the class list saved on this device. Your marks will be saved here and sent when you're back online.</Alert></div>
      )}
      {message.text && (
        <div className="mt-4"><Alert type={message.type}>{message.text}</Alert></div>
      )}

      {!classId ? (
        <p className="mt-8 text-sm text-fg-muted">
          {classes.length === 0
            ? "You're not the class (form) teacher for any class, so there's no daily register for you to mark here. If you teach a subject in a class, its class teacher marks that register."
            : "Select a class to begin."}
        </p>
      ) : loading ? (
        <div className="mt-8 h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      ) : sheet.length === 0 ? (
        <p className="mt-8 text-sm text-fg-muted">This class has no active students yet.</p>
      ) : (
        <div className="mt-6 overflow-hidden rounded-card border border-line bg-surface shadow-soft">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-line text-sm">
              <thead className="bg-sunken/60">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Student</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sheet.map((row) => (
                  <tr key={row.studentId}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-fg">{row.name}</p>
                      <p className="text-xs text-fg-subtle">{row.studentCode}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {STATUSES.map((s) => (
                          <button
                            key={s.value}
                            type="button"
                            onClick={() => setStatus(row.studentId, s.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              row.status === s.value ? s.active : "border-line text-fg-subtle hover:border-line-strong"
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
                        className="w-full min-w-40 rounded-md border border-line px-2.5 py-1.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-4 py-3">
            <Button onClick={onSave} loading={saving}>Save attendance</Button>
          </div>
        </div>
      )}
    </div>
  );
}
