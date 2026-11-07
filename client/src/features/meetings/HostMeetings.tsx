import { useState } from "react";
import { CalendarPlus, MapPin, Video } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { MeetingSession } from "@/types/meetings";
import { CreateSessionModal } from "./CreateSessionModal";
import { useCancelSession, useHostSessions, useUnbook } from "./hooks";
import { dayLabel } from "./slots";

/** A teacher's view: the times they've offered and who has booked each one. */
export function HostMeetings({ canSeeAll }: { canSeeAll: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, isError, error } = useHostSessions(all);
  const cancelSession = useCancelSession();
  const unbook = useUnbook();

  const onCancelSession = async (s: MeetingSession) => {
    if (!window.confirm(t("Cancel this whole session? Parents who booked will be told."))) return;
    try { await cancelSession.mutateAsync(s._id); toast.success(t("Session cancelled")); } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const onUnbook = async (s: MeetingSession, start: string) => {
    const reason = window.prompt(t("Tell the parent why (optional)")) ?? null;
    if (reason === null) return;
    try { await unbook.mutateAsync({ id: s._id, start, reason: reason.trim() || undefined }); toast.success(t("Meeting cancelled")); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canSeeAll ? (
          <label className="flex items-center gap-2 text-sm text-fg-muted"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-[var(--color-primary)]" /> {t("Show every teacher's sessions")}</label>
        ) : <span />}
        <Button onClick={() => setCreating(true)}><CalendarPlus className="h-4 w-4" aria-hidden="true" /> Offer meeting times</Button>
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-48 rounded-card" />}
      {data && data.length === 0 && <Card><EmptyState icon={CalendarPlus} title="No sessions yet" description="Offer a block of time and parents of your students can book a slot." /></Card>}

      {data?.map((s) => (
        <Card key={s._id}>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-medium text-fg">{dayLabel(s.date)} · {s.startTime}–{s.endTime}</h2>
                <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                  {s.teacher && all ? <span>{s.teacher.name} ·</span> : null}
                  {s.mode === "online" ? <><Video className="h-4 w-4" aria-hidden="true" /> {t("Online")}</> : <><MapPin className="h-4 w-4" aria-hidden="true" /> {s.location || t("In person")}</>}
                  <Badge tone={s.status === "cancelled" ? "neutral" : "info"}>{s.status === "cancelled" ? t("cancelled") : t("{booked} of {total} booked", { booked: s.booked, total: s.total })}</Badge>
                </p>
              </div>
              {s.status === "open" && <Button size="sm" variant="secondary" onClick={() => void onCancelSession(s)}>Cancel session</Button>}
            </div>
            <ul className="divide-y divide-line rounded-control border border-line">
              {s.slots.map((slot) => (
                <li key={slot.start} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-24 font-medium tabular-nums text-fg">{slot.start}–{slot.end}</span>
                  {slot.booked ? (
                    <>
                      <span className="min-w-0 flex-1 text-fg">{slot.parent} <span className="text-fg-muted">· {t("about {name}", { name: slot.student ?? "" })}</span>{slot.note ? <span className="block text-xs text-fg-subtle">“{slot.note}”</span> : null}</span>
                      {s.status === "open" && <Button size="sm" variant="ghost" onClick={() => void onUnbook(s, slot.start)} aria-label={t("Cancel the {time} meeting", { time: slot.start })}>Cancel</Button>}
                    </>
                  ) : <span className="text-fg-subtle">{t("Free")}</span>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
      <CreateSessionModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
