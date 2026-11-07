import { displayLocale } from "@/lib/region";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { CalendarEvent } from "@/types/calendar";
import { TYPE_META } from "./meta";
import { eventOnDay, monthLabel, todayISO } from "./dates";

// Monday first, written in the reader's language (1 Jan 2024 was a Monday).
const weekdays = () => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(displayLocale(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
const MAX_CHIPS = 3;

interface MonthGridProps {
  year: number;
  month: number;
  days: string[];
  events: CalendarEvent[];
  selected: string;
  onSelectDay: (iso: string) => void;
  onSelectEvent: (e: CalendarEvent) => void;
}

/** Month view. Days are buttons (select → details below); desktop also shows event chips. */
export function MonthGrid({ year, month, days, events, selected, onSelectDay, onSelectEvent }: MonthGridProps) {
  const today = todayISO();
  const caption = monthLabel(year, month);
  const t = useT();

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{caption}. {t("Select a day to see its events.")}</caption>
        <thead>
          <tr className="border-b border-line bg-sunken/70">
            {weekdays().map((d) => (
              <th key={d} scope="col" className="px-1 py-2.5 text-center text-xs font-semibold uppercase tracking-wider text-fg-subtle">{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 6 }, (_, w) => (
            <tr key={w} className="border-b border-line last:border-0">
              {days.slice(w * 7, w * 7 + 7).map((iso) => {
                const inMonth = Number(iso.slice(5, 7)) - 1 === month;
                const dayEvents = events.filter((e) => eventOnDay(e, iso));
                const isToday = iso === today;
                const isSel = iso === selected;
                const weekend = [5, 6].includes(days.indexOf(iso) % 7);
                return (
                  <td
                    key={iso}
                    className={cn(
                      "h-16 border-r border-line p-0 align-top last:border-r-0 md:h-28",
                      !inMonth && "bg-sunken/40",
                      weekend && inMonth && "bg-sunken/20"
                    )}
                  >
                    <div className="flex h-full flex-col p-1 md:p-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectDay(iso)}
                        aria-pressed={isSel}
                        aria-label={`${Number(iso.slice(8))} ${caption.split(" ")[0]}${dayEvents.length ? `, ${t(dayEvents.length > 1 ? "{n} events" : "{n} event", { n: dayEvents.length })}` : ""}${isToday ? `, ${t("today")}` : ""}`}
                        className={cn(
                          "mx-auto flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums transition-colors md:mx-0",
                          inMonth ? "text-fg" : "text-fg-subtle",
                          isToday && "bg-primary font-semibold text-primary-fg",
                          !isToday && isSel && "bg-accent-soft font-semibold text-accent-strong ring-1 ring-accent",
                          !isToday && !isSel && "hover:bg-sunken"
                        )}
                      >
                        {Number(iso.slice(8))}
                      </button>

                      {/* Phones: dots only */}
                      <div className="mt-1 flex justify-center gap-0.5 md:hidden" aria-hidden="true">
                        {dayEvents.slice(0, 3).map((e) => (
                          <span key={e._id} className={cn("h-1.5 w-1.5 rounded-full", TYPE_META[e.type].dot)} />
                        ))}
                      </div>

                      {/* Tablet/desktop: chips */}
                      <ul className="mt-1 hidden min-h-0 flex-1 space-y-0.5 overflow-hidden md:block">
                        {dayEvents.slice(0, MAX_CHIPS).map((e) => {
                          const { Icon, chip, label } = TYPE_META[e.type];
                          return (
                            <li key={e._id}>
                              <button
                                type="button"
                                onClick={() => onSelectEvent(e)}
                                className={cn("flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[0.6875rem] font-medium transition-[filter] hover:brightness-95", chip)}
                                aria-label={`${t(label)}: ${e.title}`}
                              >
                                <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">{e.title}</span>
                              </button>
                            </li>
                          );
                        })}
                        {dayEvents.length > MAX_CHIPS && (
                          <li>
                            <button type="button" onClick={() => onSelectDay(iso)} className="px-1.5 text-[0.6875rem] font-medium text-fg-muted hover:text-fg">
                              {t("+{n} more", { n: dayEvents.length - MAX_CHIPS })}
                            </button>
                          </li>
                        )}
                      </ul>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
