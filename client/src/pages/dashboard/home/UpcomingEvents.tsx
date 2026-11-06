import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { EventRow } from "@/features/calendar/EventList";
import type { CalendarEvent } from "@/types/calendar";
import { useT } from "@/lib/i18n";
import { Panel } from "./shared";

/** The next few school events, on every role's dashboard. */
export function UpcomingEvents({ events }: { events: CalendarEvent[] }) {
  const t = useT();
  return (
    <Panel title="Coming up" description="Upcoming events and dates that apply to you." className="mt-6">
      {events.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <CalendarDays className="h-4 w-4" aria-hidden="true" /> {t("Nothing scheduled in the next 30 days.")}
        </p>
      ) : (
        <ul className="-mx-2 divide-y divide-line">
          {events.map((e) => <li key={e._id}><EventRow event={e} showDate /></li>)}
        </ul>
      )}
      <Link to="/dashboard/calendar" className="mt-4 inline-block text-sm font-medium text-accent-strong underline-offset-4 hover:underline">
        {t("Open calendar")}
      </Link>
    </Panel>
  );
}
