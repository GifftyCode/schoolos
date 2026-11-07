import { useT } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Rss } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLES } from "@/utils/roles";
import type { CalendarEvent } from "@/types/calendar";
import { TYPE_META } from "@/features/calendar/meta";
import { Agenda, EventRow } from "@/features/calendar/EventList";
import { EventDetail } from "@/features/calendar/EventDetail";
import { EventModal } from "@/features/calendar/EventModal";
import { MonthGrid } from "@/features/calendar/MonthGrid";
import { SubscribeModal } from "@/features/calendar/SubscribeModal";
import { addDays, addMonths, eventOnDay, monthGrid, monthLabel, todayISO } from "@/features/calendar/dates";
import { useEvents } from "@/features/calendar/hooks";

const MANAGERS: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
type View = "month" | "agenda";

export default function CalendarPage() {
  const { user } = useAuth();
  const t = useT();
  const canManage = user ? MANAGERS.includes(user.role) : false;
  const today = todayISO();

  const [view, setView] = useState<View>(() => (window.matchMedia("(max-width: 767px)").matches ? "agenda" : "month"));
  const [{ year, month }, setCursor] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }));
  const [selected, setSelected] = useState(today);
  const [detail, setDetail] = useState<CalendarEvent | null>(null);
  const [editing, setEditing] = useState<{ event: CalendarEvent | null } | null>(null);
  const [subscribeOpen, setSubscribeOpen] = useState(false);

  const days = useMemo(() => monthGrid(year, month), [year, month]);
  const from = view === "month" ? days[0]! : today;
  const to = view === "month" ? days[41]! : addDays(today, 120);
  const { data: events = [], isLoading, isError, error } = useEvents(from, to);
  const dayEvents = events.filter((e) => eventOnDay(e, selected));
  const agendaEvents = events.filter((e) => e.endDate >= today);

  const go = (delta: number) => { const n = addMonths(year, month, delta); setCursor(n); };
  const goToday = () => { setCursor({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }); setSelected(today); };

  const openEvent = (e: CalendarEvent) => setDetail(e);

  return (
    <>
      <PageHeader
        title="Calendar & events"
        description="Term dates, holidays, exams and school events."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSubscribeOpen(true)}><Rss className="h-4 w-4" aria-hidden="true" /> {t("Subscribe")}</Button>
            {canManage && <Button onClick={() => setEditing({ event: null })}><CalendarPlus className="h-4 w-4" aria-hidden="true" /> {t("Add event")}</Button>}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-control border border-line bg-surface p-0.5" role="group" aria-label={t("Calendar view")}>
          {(["month", "agenda"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn("rounded-[0.5rem] px-3.5 py-1.5 text-sm font-medium capitalize transition-colors",
                view === v ? "bg-primary text-primary-fg" : "text-fg-muted hover:text-fg")}
            >
              {t(v)}
            </button>
          ))}
        </div>

        {view === "month" && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="icon" aria-label={t("Previous month")} onClick={() => go(-1)}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
            <h2 className="min-w-40 text-center font-display text-lg font-medium text-fg" aria-live="polite">{monthLabel(year, month)}</h2>
            <Button variant="secondary" size="icon" aria-label={t("Next month")} onClick={() => go(1)}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
            <Button variant="secondary" size="sm" onClick={goToday}>{t("Today")}</Button>
          </div>
        )}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-[32rem] rounded-card" />}

      {!isLoading && view === "month" && (
        <div className="space-y-5">
          <MonthGrid year={year} month={month} days={days} events={events} selected={selected} onSelectDay={setSelected} onSelectEvent={openEvent} />

          <Card>
            <CardContent>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-medium text-fg">{formatDate(selected, { weekday: "long", day: "numeric", month: "long" })}</h3>
                {canManage && <Button size="sm" variant="secondary" onClick={() => setEditing({ event: null })}>{t("Add to this day")}</Button>}
              </div>
              {dayEvents.length === 0 ? (
                <p className="text-sm text-fg-muted">{t("Nothing scheduled.")}</p>
              ) : (
                <ul className="divide-y divide-line">{dayEvents.map((e) => <li key={e._id}><EventRow event={e} onClick={openEvent} /></li>)}</ul>
              )}
            </CardContent>
          </Card>

          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-muted" aria-label={t("Legend")}>
            {(["event", "holiday", "exam", "meeting", "trip", "sports", "deadline", "term"] as const).map((ty) => (
              <li key={ty} className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", TYPE_META[ty].dot)} aria-hidden="true" />{t(TYPE_META[ty].label)}</li>
            ))}
          </ul>
        </div>
      )}

      {!isLoading && view === "agenda" && (
        <Agenda events={agendaEvents} onSelect={openEvent} empty={t("No upcoming events in the next four months.")} />
      )}

      <EventDetail event={detail} onClose={() => setDetail(null)} onEdit={canManage ? (e) => { setDetail(null); setEditing({ event: e }); } : undefined} />
      {canManage && <EventModal open={Boolean(editing)} onClose={() => setEditing(null)} event={editing?.event ?? null} defaultDate={selected} />}
      <SubscribeModal open={subscribeOpen} onClose={() => setSubscribeOpen(false)} />
    </>
  );
}
