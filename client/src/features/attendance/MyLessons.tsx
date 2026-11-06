import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ClipboardCheck, UserRoundCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useAuth } from "@/context/AuthContext";
import { loadPack } from "@/features/offline/store";
import { isNetworkError } from "@/features/offline/sync";
import { lessonKey } from "@/features/offline/types";
import { useSyncSnapshot } from "@/features/offline/useSync";
import { lessonAttendanceApi, type MyLesson } from "./api";
import { LessonRegisterModal } from "./LessonRegisterModal";

const todayLocal = () => new Date().toLocaleDateString("en-CA");

/** Today's lessons, straight from the timetable, each one tap from its register. */
export function MyLessons() {
  const [date, setDate] = useState(todayLocal);
  const [open, setOpen] = useState<MyLesson | null>(null);
  const { user } = useAuth();
  const queued = new Set(useSyncSnapshot().items.filter((i) => i.kind === "lesson").map((i) => lessonKey(i.ref)));
  const [fromDevice, setFromDevice] = useState(false);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["attendance", "lessons", date],
    queryFn: async () => {
      setFromDevice(false);
      try { return await lessonAttendanceApi.lessons(date); } catch (e) {
        // No signal: show the lessons saved on this device earlier today.
        const pack = isNetworkError(e) && user ? await loadPack(user._id) : null;
        if (!pack || pack.date !== date) throw e;
        setFromDevice(true);
        return { date, canMark: true, lessons: pack.lessons.map((l) => l.lesson) };
      }
    },
  });

  const lessons = data?.lessons ?? [];
  const isQueued = (l: MyLesson) => queued.has(lessonKey({ classId: l.class._id, subjectId: l.subject._id, slotId: l.slot._id, date }));
  const todo = lessons.filter((l) => !l.coveredAway && !l.marked && !isQueued(l)).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <TextField label="Date" type="date" value={date} max={todayLocal()} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-48" />
        {data && lessons.length > 0 && (
          <p className="text-sm text-fg-muted" aria-live="polite">
            {todo === 0 ? "All your registers are taken." : `${todo} register${todo > 1 ? "s" : ""} still to take.`}
          </p>
        )}
      </div>

      {fromDevice && <Alert type="info">You're offline. These are the lessons saved on this device. Registers you take are kept here and sent when you're back online.</Alert>}
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-20 rounded-card" />)}</div>}

      {data && lessons.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong p-10 text-center">
          <CalendarClock className="mx-auto mb-3 h-6 w-6 text-fg-subtle" aria-hidden="true" />
          <p className="font-medium text-fg">No lessons on {formatDate(date, { weekday: "long", day: "numeric", month: "long" })}</p>
          <p className="mt-1 text-sm text-fg-muted">
            It may be a weekend, a holiday, or your timetable isn't set up yet. You can still use the Daily Register and By Subject tabs.
          </p>
        </div>
      )}

      <ul className="space-y-3">
        {lessons.map((l) => {
          const waiting = isQueued(l) && !l.marked;
          const taken = Boolean(l.marked);
          return (
            <li key={`${l.entryId}`} className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-soft">
              <div className="w-24 shrink-0 text-sm tabular-nums text-fg-muted">
                <span className="block font-medium text-fg">{l.slot.name}</span>
                {l.slot.startTime}–{l.slot.endTime}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-fg">{l.subject.name} · {l.class.name}</p>
                <p className="truncate text-sm text-fg-muted">{l.room?.name ?? "No room"}</p>
              </div>

              {l.coveredAway ? (
                <Badge tone="warning"><UserRoundCheck className="h-3 w-3" aria-hidden="true" /> Covered by {l.cover?.substitute?.name}</Badge>
              ) : waiting ? (
                <>
                  <Badge tone="info">Taken · waiting to send</Badge>
                  <Button variant="secondary" size="sm" onClick={() => setOpen(l)}>Review</Button>
                </>
              ) : taken ? (
                <>
                  <Badge tone="success" dot>
                    Taken · {l.marked!.absent} absent{l.marked!.late ? `, ${l.marked!.late} late` : ""}
                  </Badge>
                  <Button variant="secondary" size="sm" onClick={() => setOpen(l)} disabled={!data?.canMark}>Review</Button>
                </>
              ) : (
                <>
                  {l.cover && <Badge tone="info">You're covering</Badge>}
                  <Button size="sm" onClick={() => setOpen(l)} disabled={!data?.canMark}>
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Take register
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <LessonRegisterModal lesson={open} date={date} onClose={() => setOpen(null)} />
    </div>
  );
}
