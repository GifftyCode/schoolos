import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card, CardContent } from "@/components/ui/Card";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import type { StudentResult } from "@/types/quizzes";

/** What a student sees after submitting, following the quiz's own result rules. */
export function ResultView({ title, result }: { title: string; result: StudentResult }) {
  const t = useT();
  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-2">
          <h2 className="font-display text-xl font-medium text-fg">{title}</h2>
          {result.timedOut && <Alert type="warning">Time ran out, so your saved answers were submitted.</Alert>}
          {result.released ? (
            <p className="font-display text-4xl text-fg" aria-live="polite">{result.score}<span className="text-xl text-fg-muted"> / {result.maxScore}</span>{result.percentage !== null && result.percentage !== undefined && <span className="ml-3 text-lg text-fg-muted">{result.percentage}%</span>}</p>
          ) : (
            <Alert type="info">Your answers are in. Your teacher will share the results.</Alert>
          )}
        </CardContent>
      </Card>

      {result.review && (
        <ol className="space-y-3" aria-label={t("Your answers")}>
          {result.review.map((q, i) => (
            <li key={q.id}>
              <Card>
                <CardContent className="space-y-2">
                  <p className="flex items-start justify-between gap-3 font-medium text-fg"><span>{i + 1}. {q.text}</span><span className={cn("shrink-0 text-sm tabular-nums", q.awarded >= q.points ? "text-success" : q.awarded > 0 ? "text-warning" : "text-danger")}>{q.awarded}/{q.points}</span></p>
                  {q.type === "short" ? (
                    <div className="text-sm">
                      <p className="text-fg-muted">{t("Your answer")}: <span className="text-fg">{q.yourAnswer || t("(blank)")}</span></p>
                      <p className="text-fg-muted">{t("Accepted")}: <span className="text-fg">{q.accepted?.join(", ")}</span></p>
                    </div>
                  ) : (
                    <ul className="space-y-1 text-sm">
                      {q.options.map((o) => (
                        <li key={o.id} className={cn("flex items-center gap-2 rounded-control px-2 py-1", o.correct && "bg-success-soft text-success", o.chosen && !o.correct && "bg-danger-soft text-danger")}>
                          {o.correct ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : o.chosen ? <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> : <span className="h-4 w-4 shrink-0" />}
                          <span>{o.text}</span>
                          <span className="sr-only">{o.correct ? t("Correct answer") : ""}{o.chosen ? ` ${t("Your choice")}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <p className="flex items-center gap-1.5 text-xs text-fg-subtle"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : ""}</p>
    </div>
  );
}
