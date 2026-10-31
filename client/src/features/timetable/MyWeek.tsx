import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { WeekScope } from "@/types/timetable";
import { WeekGrid, type GridDay } from "./WeekGrid";
import { addDaysISO, mondayISO, useWeek } from "./hooks";

interface MyWeekProps {
  scope: WeekScope;
  perspective: "class" | "teacher";
  caption: string;
  enabled?: boolean;
}

/** A read-only week with navigation: used by teachers, students, parents and leaders viewing a teacher. */
export function MyWeek({ scope, perspective, caption, enabled = true }: MyWeekProps) {
  const thisMonday = useMemo(() => mondayISO(), []);
  const [weekOf, setWeekOf] = useState(thisMonday);
  const { data, isLoading, isError, error } = useWeek(scope, weekOf, enabled);
  const todayISO = new Date().toLocaleDateString("en-CA"); // local yyyy-mm-dd

  const days: GridDay[] = (data?.days ?? []).map((d) => ({
    dayOfWeek: d.dayOfWeek,
    sub: formatDate(d.date),
    isToday: d.date === todayISO,
    inSession: Boolean(d.term) && !d.closed,
    note: d.closed ?? undefined,
    lessons: d.lessons,
  }));
  const term = data?.days.find((d) => d.term)?.term;
  const noTermAtAll = data && data.days.length > 0 && !term;
  const lessonCount = data?.days.reduce((n, d) => n + d.lessons.length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-fg">
            Week of {formatDate(weekOf, { day: "numeric", month: "long", year: "numeric" })}
          </p>
          <p className="text-xs text-fg-subtle">{term ?? (data ? "No school term in session" : "")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="icon" aria-label="Previous week" onClick={() => setWeekOf(addDaysISO(weekOf, -7))}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="sm" disabled={weekOf === thisMonday} onClick={() => setWeekOf(thisMonday)}>
            This week
          </Button>
          <Button variant="secondary" size="icon" aria-label="Next week" onClick={() => setWeekOf(addDaysISO(weekOf, 7))}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-96 rounded-card" />}
      {data && data.days.length === 0 && (
        <Alert type="info">No timetable is linked to this account yet. Ask the school office to assign you to a class.</Alert>
      )}
      {noTermAtAll && <Alert type="info">There is no school term in session this week.</Alert>}
      {data && data.days.length > 0 && (
        <>
          <WeekGrid slots={data.slots} days={days} perspective={perspective} caption={caption} />
          {term && lessonCount === 0 && <p className="text-sm text-fg-muted">No lessons are scheduled this week.</p>}
        </>
      )}
    </div>
  );
}
