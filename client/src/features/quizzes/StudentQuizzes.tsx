import { useNavigate } from "react-router-dom";
import { ClipboardList, Clock } from "lucide-react";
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
import { useMyQuizzes, useQuizAction } from "./hooks";

export function StudentQuizzes() {
  const t = useT();
  const navigate = useNavigate();
  const { data, isLoading, isError, error } = useMyQuizzes();
  const start = useQuizAction((id: string) => quizApi.start(id));

  if (isLoading) return <Skeleton className="h-48 rounded-card" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (data.length === 0) return <Card><EmptyState icon={ClipboardList} title="No quizzes yet" description="When a teacher sets an online quiz or exam for your class, it appears here." /></Card>;

  const go = async (id: string) => {
    try { const r = await start.mutateAsync(id); navigate(`/dashboard/quizzes/take/${r.attemptId}`); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <ul className="space-y-4">
      {data.map((q) => (
        <li key={q.id}>
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-medium text-fg">{q.title}</h2>
                  <p className="text-sm text-fg-muted">{q.subject} · {t(q.kind)} · {t(q.questionCount === 1 ? "{n} question" : "{n} questions", { n: q.questionCount })} · {q.maxScore} {t("marks")}</p>
                </div>
                <Badge tone={q.state === "open" ? "success" : q.state === "upcoming" ? "info" : "neutral"}>{t(q.state === "open" ? "Open" : q.state === "upcoming" ? "Opens soon" : "Closed")}</Badge>
              </div>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-subtle">
                {q.timeLimitMinutes && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> {t("{n} minutes", { n: q.timeLimitMinutes })}</span>}
                {q.opensAt && q.state === "upcoming" && <span>{t("Opens {date}", { date: formatDateTime(q.opensAt) })}</span>}
                {q.closesAt && q.state !== "closed" && <span>{t("Closes {date}", { date: formatDateTime(q.closesAt) })}</span>}
                <span>{t("Attempts used: {used} of {max}", { used: q.attemptsUsed, max: q.maxAttempts })}</span>
              </p>
              {q.last && (
                <p className="text-sm text-fg">{q.last.released ? t("Last score: {score} / {max}", { score: q.last.score ?? 0, max: q.last.maxScore ?? 0 }) : t("Submitted. Results will be shared by your teacher.")}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {q.canStart && <Button onClick={() => void go(q.id)} loading={start.isPending && start.variables === q.id}>{q.inProgressAttemptId ? "Continue" : q.attemptsUsed > 0 ? "Try again" : "Start"}</Button>}
                {q.last && q.last.status === "submitted" && <Button variant="secondary" onClick={() => navigate(`/dashboard/quizzes/take/${q.last!.attemptId}`)}>View result</Button>}
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
