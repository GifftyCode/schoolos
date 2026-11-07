import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { quizApi } from "@/api/quizApi";
import { useClasses } from "@/features/timetable/hooks";
import type { QuizFull, QuizSummary } from "@/types/quizzes";
import { QuizBuilder } from "./QuizBuilder";
import { QuizResultsModal } from "./QuizResultsModal";
import { useQuizAction, useQuizzes } from "./hooks";

export function TeacherQuizzes() {
  const t = useT();
  const { data, isLoading, isError, error } = useQuizzes();
  const classes = useClasses();
  const [building, setBuilding] = useState<{ quiz: QuizFull | null } | null>(null);
  const [results, setResults] = useState<QuizSummary | null>(null);
  const act = useQuizAction(async ({ fn }: { fn: () => Promise<unknown>; done: string }) => fn());

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try { await act.mutateAsync({ fn, done }); toast.success(t(done)); } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const edit = async (q: QuizSummary) => {
    try { setBuilding({ quiz: await quizApi.get(q._id) }); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><Button onClick={() => setBuilding({ quiz: null })}><Plus className="h-4 w-4" aria-hidden="true" /> New quiz or exam</Button></div>
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-48 rounded-card" />}
      {data && data.length === 0 && <Card><EmptyState icon={ClipboardList} title="No quizzes yet" description="Create a quiz or exam. Students take it online and it is marked for you." /></Card>}
      <ul className="space-y-4">
        {data?.map((q) => (
          <li key={q._id}>
            <Card>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-medium text-fg">{q.title}</h2>
                    <p className="text-sm text-fg-muted">{q.class.name} · {q.subject.name} · {t(q.kind)} · {t(q.questionCount === 1 ? "{n} question" : "{n} questions", { n: q.questionCount })} · {q.maxScore} {t("marks")}</p>
                  </div>
                  <Badge tone={q.status === "published" ? "success" : q.status === "draft" ? "warning" : "neutral"}>{t(q.status === "published" ? "Published" : q.status === "draft" ? "Draft" : "Closed")}</Badge>
                </div>
                <p className="text-xs text-fg-subtle">
                  {q.timeLimitMinutes ? `${t("{n} minutes", { n: q.timeLimitMinutes })} · ` : ""}{t("Attempts: {n}", { n: q.maxAttempts })}
                  {q.opensAt ? ` · ${t("Opens {date}", { date: formatDateTime(q.opensAt) })}` : ""}{q.closesAt ? ` · ${t("Closes {date}", { date: formatDateTime(q.closesAt) })}` : ""}
                  {q.status !== "draft" ? ` · ${t("{n} students have submitted", { n: q.students ?? 0 })}` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void edit(q)}>Edit</Button>
                  {q.status === "draft" && <Button size="sm" onClick={() => void run(() => quizApi.publish(q._id), "Quiz published")}>Publish</Button>}
                  {q.status === "published" && <Button size="sm" variant="secondary" onClick={() => void run(() => quizApi.close(q._id), "Quiz closed")}>Close</Button>}
                  {q.status === "closed" && !q.gradebookSent && <Button size="sm" variant="secondary" onClick={() => void run(() => quizApi.reopen(q._id), "Quiz reopened")}>Reopen</Button>}
                  {q.status !== "draft" && <Button size="sm" variant="secondary" onClick={() => setResults(q)}>Results</Button>}
                  {(q.status === "draft" || (q.submitted ?? 0) === 0) && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t("Delete this quiz?"))) void run(() => quizApi.remove(q._id), "Quiz deleted"); }}>Delete</Button>}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <QuizBuilder open={Boolean(building)} quiz={building?.quiz ?? null} onClose={() => setBuilding(null)} />
      <QuizResultsModal quizId={results?._id ?? null} classAcademicYearId={results ? classes.data?.find((c) => c._id === results.class._id)?.academicYearId : undefined} onClose={() => setResults(null)} />
    </div>
  );
}
