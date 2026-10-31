import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Clash, Lesson, Slot } from "@/types/timetable";
import { CopyTermModal } from "./CopyTermModal";
import { LessonModal, type LessonTarget } from "./LessonModal";
import { WeekGrid, type GridDay } from "./WeekGrid";
import { useClashes, useClasses, useEntries, useSlots, useTerms } from "./hooks";

function ClashAlert({ clashes }: { clashes: Clash[] }) {
  const [all, setAll] = useState(false);
  if (clashes.length === 0) return null;
  const shown = all ? clashes : clashes.slice(0, 3);
  return (
    <Alert type="warning" title={`${clashes.length} teacher clash${clashes.length > 1 ? "es" : ""} to resolve`}>
      <ul className="list-disc space-y-0.5 pl-4">
        {shown.map((c, i) => (
          <li key={i}>{c.teacher} is in {c.lessons.map((l) => `${l.class} (${l.subject})`).join(" and ")} on {c.day}, {c.period}.</li>
        ))}
      </ul>
      {clashes.length > 3 && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} className="mt-2 font-medium underline underline-offset-2">
          {all ? "Show fewer" : `Show all ${clashes.length}`}
        </button>
      )}
    </Alert>
  );
}

/** The master timetable editor: pick a term and class, click a cell to schedule. */
export function ManagerTimetable() {
  const terms = useTerms();
  const classes = useClasses();
  const slots = useSlots();
  const [termId, setTermId] = useState("");
  const [classId, setClassId] = useState("");
  const [target, setTarget] = useState<LessonTarget | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);

  const activeTermId = termId || terms.data?.defaultTermId || "";
  const term = terms.data?.terms.find((t) => t.id === activeTermId);
  // A class belongs to one academic year, so only offer classes of the chosen term's year.
  const classOptions = useMemo(
    () => (classes.data ?? []).filter((c) => !term || c.academicYearId === term.yearId),
    [classes.data, term]
  );
  const klass = classOptions.find((c) => c._id === classId);

  const entries = useEntries(activeTermId, klass?._id ?? "");
  const clashes = useClashes(activeTermId);

  const days: GridDay[] = [1, 2, 3, 4, 5].map((d) => ({
    dayOfWeek: d,
    lessons: (entries.data ?? []).filter((l) => l.dayOfWeek === d),
  }));

  if (terms.isError || classes.isError || slots.isError) {
    return <Alert type="error">{getErrorMessage(terms.error ?? classes.error ?? slots.error)}</Alert>;
  }
  if (terms.isLoading || classes.isLoading || slots.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (!terms.data?.terms.length) {
    return <Alert type="info">Add an academic year with at least one term under Settings before building a timetable.</Alert>;
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <SelectField label="Term" value={activeTermId} onChange={(e) => { setTermId(e.target.value); setClassId(""); }}>
          {terms.data.terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </SelectField>
        <SelectField label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>
          <option value="">Select a class…</option>
          {classOptions.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </SelectField>
        <Button variant="secondary" onClick={() => setCopyOpen(true)}>
          <Copy className="h-4 w-4" aria-hidden="true" /> Copy from a term
        </Button>
      </div>

      <ClashAlert clashes={clashes.data ?? []} />

      {!klass ? (
        <p className="rounded-card border border-dashed border-line-strong p-10 text-center text-sm text-fg-muted">
          Select a class to view and edit its weekly timetable.
        </p>
      ) : entries.isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : (
        <WeekGrid
          caption={`Weekly timetable for ${klass.name}`}
          perspective="class"
          slots={slots.data as Slot[]}
          days={days}
          onLessonClick={(l: Lesson) => setTarget({ type: "edit", lesson: l })}
          onEmptyClick={(d, s) => setTarget({ type: "create", dayOfWeek: d.dayOfWeek, slotId: s._id })}
        />
      )}

      {klass && (
        <LessonModal target={target} onClose={() => setTarget(null)} termId={activeTermId} klass={klass} slots={slots.data ?? []} />
      )}
      <CopyTermModal
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        terms={terms.data.terms}
        toTermId={activeTermId}
        classId={klass?._id}
        className={klass?.name}
      />
    </div>
  );
}
