import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/lib/i18n";
import { cachedLessonSheet } from "@/features/offline/store";
import { enqueue, isNetworkError } from "@/features/offline/sync";
import { lessonAttendanceApi, type AttendanceStatus, type MyLesson, type SheetRow } from "./api";

const OPTIONS: { value: AttendanceStatus; label: string; active: string }[] = [
  { value: "present", label: "Present", active: "border-success bg-success-soft text-success" },
  { value: "late", label: "Late", active: "border-warning bg-warning-soft text-warning" },
  { value: "absent", label: "Absent", active: "border-danger bg-danger-soft text-danger" },
  { value: "excused", label: "Excused", active: "border-line-strong bg-sunken text-fg" },
];

interface Props {
  lesson: MyLesson | null;
  date: string;
  readOnly?: boolean;
  onClose: () => void;
}

/** The register for one lesson: a roster with a status for every student. */
export function LessonRegisterModal({ lesson, date, readOnly = false, onClose }: Props) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const t = useT();
  const userId = user?._id;
  const [usingSaved, setUsingSaved] = useState(false); // the class list came from this device, not the server
  const baseline = useRef<Map<string, AttendanceStatus | null>>(new Map()); // what the screen showed when opened
  const ref = lesson
    ? { classId: lesson.class._id, subjectId: lesson.subject._id, slotId: lesson.slot._id, date }
    : null;
  const sheet = useQuery({
    queryKey: ["attendance", "sheet", ref],
    queryFn: async () => {
      setUsingSaved(false);
      try { return await lessonAttendanceApi.sheet(ref!); } catch (e) {
        // No signal: use the class list saved on this device earlier today.
        const saved = isNetworkError(e) && userId ? await cachedLessonSheet(userId, ref!) : null;
        if (!saved) throw e;
        setUsingSaved(true);
        return saved.map((r) => ({ ...r }));
      }
    },
    enabled: Boolean(ref),
    gcTime: 0,
  });

  const [rows, setRows] = useState<SheetRow[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (sheet.data) { setRows(sheet.data); baseline.current = new Map(sheet.data.map((r) => [r.studentId, r.status])); setError(""); } }, [sheet.data]);

  const setStatus = (id: string, status: AttendanceStatus) =>
    setRows((r) => r.map((x) => (x.studentId === id ? { ...x, status } : x)));
  const counts = OPTIONS.map((o) => ({ ...o, n: rows.filter((r) => r.status === o.value).length }));
  const unmarked = rows.filter((r) => !r.status).length;

  const save = async () => {
    if (!ref) return;
    if (unmarked > 0) {
      setError(`${unmarked} student${unmarked > 1 ? "s are" : " is"} still unmarked.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
      await lessonAttendanceApi.mark(ref, rows.map((r) => ({ studentId: r.studentId, status: r.status!, remarks: r.remarks })));
      toast.success(t("Register saved"));
      void qc.invalidateQueries({ queryKey: ["attendance"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
    } catch (err) {
      if (userId && lesson && isNetworkError(err)) {
        // No signal: keep the register safely on this device. It's sent automatically when the connection returns.
        await enqueue({
          userId, kind: "lesson", ref,
          label: `${lesson.subject.name} · ${lesson.class.name}`, sub: `${lesson.slot.name}, ${lesson.slot.startTime}–${lesson.slot.endTime}`,
          entries: rows.map((r) => ({ studentId: r.studentId, name: r.name, status: r.status!, remarks: r.remarks, baseline: baseline.current.get(r.studentId) ?? null })),
        });
        toast.success(t("Saved on this device. It will be sent when you're back online."));
        onClose();
      } else setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(lesson)}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={lesson ? `${lesson.subject.name} · ${lesson.class.name}` : "Register"}
      description={lesson ? `${lesson.slot.name}, ${lesson.slot.startTime}–${lesson.slot.endTime}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t(readOnly ? "Close" : "Cancel")}</Button>
          {!readOnly && <Button onClick={save} loading={saving} disabled={sheet.isLoading || rows.length === 0}>{t("Save register")}</Button>}
        </>
      }
    >
      <div className="space-y-4">
        {usingSaved && <Alert type="info">You're offline. This is the class list saved on this device. Your marks will be saved here and sent when you're back online.</Alert>}
        {sheet.isError && <Alert type="error">{getErrorMessage(sheet.error)}</Alert>}
        {error && <Alert type="error">{error}</Alert>}
        {sheet.isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}
        {sheet.data && rows.length === 0 && <Alert type="info">There are no active students in this class.</Alert>}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg-muted" aria-live="polite">
                {counts.map((c) => `${c.n} ${c.label.toLowerCase()}`).join(" · ")}
                {unmarked > 0 && ` · ${unmarked} unmarked`}
              </p>
              {!readOnly && (
                <Button variant="secondary" size="sm" onClick={() => setRows((r) => r.map((x) => ({ ...x, status: "present" })))}>
                  <CheckCheck className="h-4 w-4" aria-hidden="true" /> {t("Mark all present")}
                </Button>
              )}
            </div>
            <ul className="divide-y divide-line rounded-card border border-line">
              {rows.map((row) => (
                <li key={row.studentId} className="px-3 py-2.5 sm:flex sm:items-center sm:justify-between sm:gap-4">
                  <fieldset className="contents">
                    <legend className="sr-only">Attendance for {row.name}</legend>
                    <div className="min-w-0 pb-2 sm:pb-0">
                      <p className="truncate text-sm font-medium text-fg">{row.name}</p>
                      <p className="text-xs text-fg-subtle">{row.studentCode}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {OPTIONS.map((o) => {
                        const checked = row.status === o.value;
                        return (
                          <label
                            key={o.value}
                            className={cn(
                              "relative cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                              "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
                              checked ? o.active : "border-line text-fg-muted hover:bg-sunken",
                              readOnly && "pointer-events-none"
                            )}
                          >
                            <input
                              type="radio"
                              name={`status-${row.studentId}`}
                              value={o.value}
                              checked={checked}
                              onChange={() => setStatus(row.studentId, o.value)}
                              disabled={readOnly}
                              className="sr-only"
                            />
                            {t(o.label)}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
