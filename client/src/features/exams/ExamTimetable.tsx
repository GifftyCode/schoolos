import { useMemo, useState } from "react";
import { CalendarPlus, Clock, DoorOpen, Eye, Pencil } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useClasses, useTerms } from "@/features/timetable/hooks";
import type { Sitting } from "./api";
import { SittingModal } from "./SittingModal";
import { useSittings } from "./hooks";

const todayISO = () => new Date().toLocaleDateString("en-CA");

function SittingRow({ s, onEdit }: { s: Sitting; onEdit?: (s: Sitting) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3.5">
      <div className="w-28 shrink-0 text-sm tabular-nums text-fg-muted">
        <Clock className="mr-1.5 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />
        {s.startTime}–{s.endTime}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-fg">{s.subject.name} · {s.class.name}</p>
        <p className="truncate text-sm text-fg-muted">
          {s.assessment.name}
          {s.room && <> · <DoorOpen className="inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" /> {s.room.name}</>}
        </p>
        {s.invigilators && s.invigilators.length > 0 && (
          <p className="truncate text-xs text-fg-subtle">Invigilators: {s.invigilators.map((i) => i.name).join(", ")}</p>
        )}
        {s.notes && <p className="text-xs text-fg-subtle">{s.notes}</p>}
      </div>
      {s.invigilating && <Badge tone="info"><Eye className="h-3 w-3" aria-hidden="true" /> You invigilate</Badge>}
      {onEdit && <Button size="sm" variant="secondary" onClick={() => onEdit(s)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>}
    </li>
  );
}

/** The exam timetable: managed by leadership, read by teachers, students and parents. */
export function ExamTimetable({ canManage }: { canManage: boolean }) {
  const terms = useTerms();
  const classes = useClasses();
  const [termId, setTermId] = useState("");
  const [classId, setClassId] = useState("");
  const [past, setPast] = useState(false);
  const [editing, setEditing] = useState<{ sitting: Sitting | null } | null>(null);

  const activeTerm = termId || terms.data?.defaultTermId || "";
  const filters = canManage ? { termId: activeTerm || undefined, classId: classId || undefined } : {};
  const { data = [], isLoading, isError, error } = useSittings(filters);

  const today = todayISO();
  const visible = canManage || past ? data : data.filter((s) => s.date >= today);
  const groups = useMemo(() => {
    const m = new Map<string, Sitting[]>();
    for (const s of visible) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return [...m.entries()];
  }, [visible]);
  const scheduled = useMemo(() => new Set(data.map((s) => s.assessment._id)), [data]);
  const termClasses = (classes.data ?? []).filter((c) => !terms.data || c.academicYearId === terms.data.terms.find((t) => t.id === activeTerm)?.yearId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-4">
        {canManage && (
          <>
            <SelectField label="Term" className="w-64" value={activeTerm} onChange={(e) => { setTermId(e.target.value); setClassId(""); }}>
              {terms.data?.terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </SelectField>
            <SelectField label="Class" className="w-56" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All classes</option>
              {termClasses.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </SelectField>
            <Button className="ml-auto" onClick={() => setEditing({ sitting: null })} disabled={!activeTerm}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" /> Schedule exam
            </Button>
          </>
        )}
        {!canManage && <Checkbox label="Include past exams" checked={past} onCheckedChange={(c) => setPast(c === true)} />}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <div className="space-y-3"><Skeleton className="h-24 rounded-card" /><Skeleton className="h-24 rounded-card" /></div>}

      {!isLoading && groups.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong p-10 text-center">
          <p className="font-medium text-fg">{canManage ? "No exams scheduled" : "No upcoming exams"}</p>
          <p className="mt-1 text-sm text-fg-muted">
            {canManage ? "Create an exam under Results, then schedule it here." : "When the school schedules an exam, it appears here and on the calendar."}
          </p>
        </div>
      )}

      {groups.map(([date, items]) => (
        <section key={date} aria-label={formatDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
          <h3 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
            {formatDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </h3>
          <ul className="divide-y divide-line rounded-card border border-line bg-surface shadow-soft">
            {items.map((s) => <SittingRow key={s._id} s={s} onEdit={canManage ? (x) => setEditing({ sitting: x }) : undefined} />)}
          </ul>
        </section>
      ))}

      {canManage && (
        <SittingModal open={Boolean(editing)} onClose={() => setEditing(null)} sitting={editing?.sitting ?? null} termId={activeTerm} scheduledAssessmentIds={scheduled} />
      )}
    </div>
  );
}
