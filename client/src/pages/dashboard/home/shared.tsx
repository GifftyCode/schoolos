import { useT } from "@/lib/i18n";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, UserRoundCheck } from "lucide-react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/Badge";
import type { AdmissionsBlock, ChildSnapshot, TodayLesson } from "@/types/dashboard";

export const STATUS_LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  documents_required: "Documents required",
  interview_scheduled: "Interview scheduled",
  assessment_scheduled: "Assessment scheduled",
  accepted: "Accepted",
  waitlisted: "Waitlisted",
};

export function pipelineItems(a: AdmissionsBlock) {
  return a.pipeline.map((p) => ({ label: STATUS_LABELS[p.status] ?? p.status, count: p.count }));
}

export function Panel({
  title, description, children, className,
}: { title: string; description?: string; children: ReactNode; className?: string }) {
  const t = useT();
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <div>
          <CardTitle>{t(title)}</CardTitle>
          {description && <CardDescription>{t(description)}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Today's timetable, compact. `perspective` decides whether to show the class or the teacher. */
export function TodaysLessons({ lessons, perspective }: { lessons: TodayLesson[]; perspective: "teacher" | "class" }) {
  return (
    <Panel title="Today's lessons" description="From the timetable, including any cover arrangements.">
      {lessons.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <CalendarClock className="h-4 w-4" aria-hidden="true" /> No lessons scheduled today.
        </p>
      ) : (
        <ol className="divide-y divide-line">
          {lessons.map((l) => (
            <li key={l.entryId} className="flex items-center gap-4 py-3">
              <span className="w-24 shrink-0 text-sm tabular-nums text-fg-muted">{l.start}–{l.end}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-fg">{l.subject}</span>
                <span className="block truncate text-xs text-fg-subtle">
                  {perspective === "teacher" ? l.className : l.teacher}{l.room ? ` · ${l.room}` : ""}
                </span>
              </span>
              {l.covered && (
                <Badge tone="warning"><UserRoundCheck className="h-3 w-3" aria-hidden="true" /> Cover</Badge>
              )}
            </li>
          ))}
        </ol>
      )}
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
        {perspective === "teacher" && (
          <Link to="/dashboard/attendance" className="text-sm font-medium text-accent-strong underline-offset-4 hover:underline">
            Take registers
          </Link>
        )}
        <Link to="/dashboard/timetable" className="text-sm font-medium text-accent-strong underline-offset-4 hover:underline">
          View full timetable
        </Link>
      </div>
    </Panel>
  );
}

/** Lessons skipped while in school, the signal parents most want to hear about early. */
export function MissedLessonsAlert({ lessons, who }: { lessons: ChildSnapshot["missedLessons"]; who: "your child" | "you" }) {
  const t = useT();
  if (lessons.length === 0) return null;
  return (
    <div role="status" className="rounded-control border border-warning/30 bg-warning-soft p-3.5 text-sm text-warning">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {lessons.length === 1 ? t("A lesson was missed this week") : t("{n} lessons were missed this week", { n: lessons.length })}
      </p>
      <p className="mt-1 opacity-90">
        {t(who === "you" ? "You were in school but marked absent from:" : "Your child was in school but marked absent from:")}
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
        {lessons.map((m) => (
          <li key={`${m.date}-${m.subject}-${m.period}`}>
            {m.subject}{m.period ? `, ${m.period}${m.startTime ? ` (${m.startTime})` : ""}` : ""} · {formatDate(m.date, { weekday: "short", day: "numeric", month: "short" })}
          </li>
        ))}
      </ul>
    </div>
  );
}
