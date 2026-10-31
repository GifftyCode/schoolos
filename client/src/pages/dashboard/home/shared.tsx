import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Link } from "react-router-dom";
import { CalendarClock, UserRoundCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { AdmissionsBlock, TodayLesson } from "@/types/dashboard";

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
  return (
    <Card className={className}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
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
      <Link to="/dashboard/timetable" className="mt-4 inline-block text-sm font-medium text-accent-strong underline-offset-4 hover:underline">
        View full timetable
      </Link>
    </Panel>
  );
}
