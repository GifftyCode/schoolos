import { useT } from "@/lib/i18n";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { CalendarEvent } from "@/types/calendar";
import { TYPE_META } from "./meta";
import { rangeLabel, timeLabel } from "./dates";

/** One event row, used by the agenda, the selected-day panel and dashboards. */
export function EventRow({ event, onClick, showDate = false }: { event: CalendarEvent; onClick?: (e: CalendarEvent) => void; showDate?: boolean }) {
  const { Icon, chip, label } = TYPE_META[event.type];
  const t = useT();
  const body = (
    <>
      <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", chip)}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium text-fg">{event.title}</span>
        <span className="block truncate text-xs text-fg-muted">
          {t(label)} · {showDate ? `${rangeLabel(event, (d) => formatDate(d))} · ` : ""}{timeLabel(event)}
        </span>
        {event.location && (
          <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-fg-subtle">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" /> {event.location}
          </span>
        )}
      </span>
    </>
  );
  const cls = "flex w-full items-start gap-3 rounded-control px-2 py-2.5";
  return onClick ? (
    <button type="button" onClick={() => onClick(event)} className={cn(cls, "transition-colors hover:bg-sunken")}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Events grouped under date headings (agenda view). */
export function Agenda({ events, onSelect, empty }: { events: CalendarEvent[]; onSelect: (e: CalendarEvent) => void; empty: string }) {
  if (events.length === 0) return <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-fg-muted">{empty}</p>;
  const groups = new Map<string, CalendarEvent[]>();
  for (const e of events) groups.set(e.startDate, [...(groups.get(e.startDate) ?? []), e]);
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([date, items]) => (
        <section key={date} aria-label={formatDate(date, { weekday: "long", day: "numeric", month: "long" })}>
          <h2 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
            {formatDate(date, { weekday: "long", day: "numeric", month: "long" })}
          </h2>
          <ul className="divide-y divide-line rounded-card border border-line bg-surface p-1 shadow-soft">
            {items.map((e) => <li key={e._id}><EventRow event={e} onClick={onSelect} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
