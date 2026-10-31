import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserRoundCheck, Undo2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { Skeleton } from "@/components/ui/Skeleton";
import { Card, CardContent } from "@/components/ui/Card";
import { toast } from "@/components/ui/toast";
import { staffApi } from "@/api/staffApi";
import { timetableApi } from "@/api/timetableApi";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Lesson } from "@/types/timetable";
import { addDaysISO, mondayISO, useFree, useTimetableMutation, useWeek } from "./hooks";

function ArrangeModal({ lesson, date, termId, onClose }: { lesson: Lesson | null; date: string; termId: string; onClose: () => void }) {
  const [substituteId, setSubstituteId] = useState("");
  const [reason, setReason] = useState("");
  const free = useFree(lesson ? { termId, dayOfWeek: lesson.dayOfWeek, slotId: lesson.slot._id, date } : null);
  const create = useTimetableMutation(timetableApi.createSubstitution);
  const teachers = (free.data?.teachers ?? []).filter((t) => t._id !== lesson?.teacher?._id);

  const close = () => { setSubstituteId(""); setReason(""); create.reset(); onClose(); };
  const save = async () => {
    if (!lesson) return;
    try {
      await create.mutateAsync({ entryId: lesson.entryId, date, substituteId, reason: reason || undefined });
      toast.success("Cover arranged");
      close();
    } catch { /* inline */ }
  };

  return (
    <Modal open={Boolean(lesson)} onClose={close} title="Arrange cover"
      description={lesson ? `${lesson.subject.name} · ${lesson.class.name} · ${lesson.slot.name} (${lesson.slot.startTime}), ${formatDate(date, { weekday: "long", day: "numeric", month: "long" })}` : undefined}
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button onClick={save} disabled={!substituteId} loading={create.isPending}>Arrange cover</Button></>}>
      <div className="space-y-4">
        {create.isError && <Alert type="error">{getErrorMessage(create.error)}</Alert>}
        <SelectField label="Substitute teacher" hint="Only teachers free at this period are listed." value={substituteId} onChange={(e) => setSubstituteId(e.target.value)}>
          <option value="">{free.isLoading ? "Checking availability…" : "Select a teacher…"}</option>
          {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </SelectField>
        <TextField label="Reason (optional)" placeholder="e.g. Sick leave" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}

/** Pick a date and an absent teacher, then arrange cover for each of their lessons that day. */
export function CoverPanel() {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [teacherId, setTeacherId] = useState("");
  const [arranging, setArranging] = useState<Lesson | null>(null);

  const staff = useQuery({
    queryKey: ["staff", "teachers"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await staffApi.list({ limit: 200, status: "active" });
      return (data.items as { _id: string; user: { firstName: string; lastName: string } }[]);
    },
  });
  const week = useWeek({ teacherId }, mondayISO(new Date(`${date}T12:00:00`)), Boolean(teacherId && date));
  const day = week.data?.days.find((d) => d.date === date);
  const upcoming = useQuery({
    queryKey: ["timetable", "cover-list", date],
    queryFn: () => timetableApi.substitutions(date, addDaysISO(date, 14)),
    enabled: Boolean(date),
  });
  const remove = useTimetableMutation((id: string) => timetableApi.deleteSubstitution(id));

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-fg-muted">When a teacher is away, choose the date and teacher to see their lessons, then assign a free colleague to each one. The normal timetable stays unchanged.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <SelectField label="Absent teacher" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
          <option value="">Select a teacher…</option>
          {staff.data?.map((s) => <option key={s._id} value={s._id}>{s.user.firstName} {s.user.lastName}</option>)}
        </SelectField>
      </div>

      {teacherId && (
        week.isLoading ? <Skeleton className="h-32 rounded-card" /> :
        week.isError ? <Alert type="error">{getErrorMessage(week.error)}</Alert> :
        !day?.term ? <Alert type="info">No school term is in session on that date.</Alert> :
        day.lessons.length === 0 ? <Alert type="info">This teacher has no lessons on that day.</Alert> : (
          <Card>
            <CardContent>
              <ul className="divide-y divide-line">
                {day.lessons.map((l) => (
                  <li key={l.entryId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium text-fg">{l.subject.name} · {l.class.name}</p>
                      <p className="text-sm text-fg-muted">{l.slot.name} · {l.slot.startTime}–{l.slot.endTime}{l.room ? ` · ${l.room.name}` : ""}</p>
                    </div>
                    {l.cover ? (
                      <Badge tone="warning" dot>Covered by {l.cover.substitute?.name}</Badge>
                    ) : (
                      <Button size="sm" onClick={() => setArranging(l)}><UserRoundCheck className="h-4 w-4" aria-hidden="true" /> Arrange cover</Button>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )
      )}

      <div>
        <h3 className="mb-3 font-display text-lg font-medium text-fg">Cover arranged, next 2 weeks</h3>
        {upcoming.isLoading ? <Skeleton className="h-20 rounded-card" /> : (upcoming.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-fg-muted">No cover arranged.</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface shadow-soft">
            {upcoming.data!.map((c) => (
              <li key={c._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium text-fg">{formatDate(c.date, { weekday: "short", day: "numeric", month: "short" })} · {c.lesson.slot.name} · {c.lesson.subject.name} ({c.lesson.class.name})</p>
                  <p className="text-fg-muted">{c.lesson.teacher?.name} → <span className="font-medium text-fg">{c.substitute?.name}</span>{c.reason ? ` · ${c.reason}` : ""}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => remove.mutate(c._id)} aria-label={`Remove cover for ${c.lesson.subject.name} on ${c.date}`}>
                  <Undo2 className="h-4 w-4" aria-hidden="true" /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ArrangeModal lesson={arranging} date={date} termId={day?.termId ?? ""} onClose={() => setArranging(null)} />
    </div>
  );
}
