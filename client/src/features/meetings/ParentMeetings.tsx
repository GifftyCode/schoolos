import { useState } from "react";
import { CalendarClock, MapPin, Video } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { MeetingSession } from "@/types/meetings";
import { useAvailable, useBook, useUnbook } from "./hooks";
import { dayLabel } from "./slots";

/** A parent's view: pick a child, then a time with one of that child's teachers. */
export function ParentMeetings() {
  const t = useT();
  const { data, isLoading, isError, error } = useAvailable();
  const [active, setActive] = useState("");
  const [pick, setPick] = useState<{ session: MeetingSession; start: string; end: string } | null>(null);
  const [note, setNote] = useState("");
  const book = useBook();
  const unbook = useUnbook();

  if (isLoading) return <Skeleton className="h-64 rounded-card" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (data.length === 0) return <Card><EmptyState icon={CalendarClock} title="No children linked yet" description="Once a child is enrolled, you can book meetings with their teachers here." /></Card>;

  const child = data.find((c) => c.student.id === active) ?? data[0]!;
  const mineCount = child.sessions.reduce((n, s) => n + s.slots.filter((x) => x.mine).length, 0);

  const confirm = async () => {
    if (!pick) return;
    try {
      await book.mutateAsync({ id: pick.session._id, studentId: child.student.id, start: pick.start, note: note.trim() || undefined });
      toast.success(t("Meeting booked"));
      setPick(null); setNote("");
    } catch { /* shown in the dialog */ }
  };
  const cancel = async (s: MeetingSession, start: string) => {
    if (!window.confirm(t("Cancel this meeting?"))) return;
    try { await unbook.mutateAsync({ id: s._id, start }); toast.success(t("Meeting cancelled")); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <div className="space-y-5">
      {data.length > 1 && <Tabs tabs={data.map((c) => ({ value: c.student.id, label: c.student.name }))} active={child.student.id} onChange={setActive} />}
      {mineCount > 0 && <Alert type="success">{t(mineCount === 1 ? "You have 1 meeting booked for {name}." : "You have {n} meetings booked for {name}.", { n: mineCount, name: child.student.name })}</Alert>}

      {child.sessions.length === 0 ? (
        <Card><EmptyState icon={CalendarClock} title="No meeting times are open" description="When a teacher offers meeting times, they appear here and you'll get a notification." /></Card>
      ) : child.sessions.map((s) => (
        <Card key={s._id}>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-medium text-fg">{dayLabel(s.date)}</h2>
                <p className="text-sm text-fg-muted">{s.teacher?.name}{s.teacherLabel ? ` · ${s.teacherLabel}` : ""} · {s.startTime}–{s.endTime}</p>
              </div>
              <p className="flex items-center gap-1.5 text-sm text-fg-muted">
                {s.mode === "online" ? <Video className="h-4 w-4" aria-hidden="true" /> : <MapPin className="h-4 w-4" aria-hidden="true" />}
                {s.mode === "online" ? t("Online") : s.location || t("In person")}
              </p>
            </div>
            {s.slots.some((x) => x.mine) && s.mode === "online" && s.onlineLink && (
              <p className="text-sm"><a className="font-medium text-accent-strong underline-offset-4 hover:underline" href={s.onlineLink} target="_blank" rel="noreferrer">{t("Join the online meeting")}</a></p>
            )}
            <ul className="flex flex-wrap gap-2" aria-label={t("Meeting times")}>
              {s.slots.map((slot) => slot.mine ? (
                <li key={slot.start} className="flex items-center gap-2 rounded-control border border-success/40 bg-success-soft px-3 py-1.5 text-sm text-success">
                  <span className="font-medium">{slot.start}</span> {t("Your meeting")}
                  <Button size="sm" variant="ghost" onClick={() => void cancel(s, slot.start)} aria-label={t("Cancel the {time} meeting", { time: slot.start })}>{t("Cancel")}</Button>
                </li>
              ) : (
                <li key={slot.start}>
                  <button type="button" disabled={slot.booked} onClick={() => { setPick({ session: s, start: slot.start, end: slot.end }); setNote(""); book.reset(); }}
                    className={cn("rounded-control border px-3 py-1.5 text-sm font-medium tabular-nums transition-colors",
                      slot.booked ? "cursor-not-allowed border-line bg-sunken text-fg-subtle line-through" : "border-line-strong text-fg hover:bg-accent-soft")}
                    aria-label={slot.booked ? t("{time}, already taken", { time: slot.start }) : t("Book {time}", { time: slot.start })}>
                    {slot.start}
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      <Modal open={Boolean(pick)} onClose={() => setPick(null)} title="Confirm your meeting"
        description={pick ? t("{day}, {start}–{end} with {teacher}, about {student}.", { day: dayLabel(pick.session.date), start: pick.start, end: pick.end, teacher: pick.session.teacher?.name ?? "", student: child.student.name }) : undefined}
        footer={<><Button variant="secondary" onClick={() => setPick(null)}>Cancel</Button><Button onClick={() => void confirm()} loading={book.isPending}>Book this time</Button></>}>
        <div className="space-y-3">
          {book.isError && <Alert type="error">{getErrorMessage(book.error)}</Alert>}
          <Textarea label="What would you like to talk about? (optional)" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
