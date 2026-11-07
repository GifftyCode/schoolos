import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { quizApi } from "@/api/quizApi";
import { useQuizAction } from "./hooks";

/** One student's paper as the teacher sees it, with the right answers, and a way to change a mark. */
export function AttemptReviewModal({ attemptId, onClose }: { attemptId: string | null; onClose: () => void }) {
  const t = useT();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["quizzes", "review", attemptId], queryFn: () => quizApi.review(attemptId!), enabled: Boolean(attemptId) });
  const [marks, setMarks] = useState<Record<string, string>>({});
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.review.map((q) => [q.id, String(q.awarded)]))); }, [data]);
  const save = useQuizAction((awards: Record<string, number>) => quizApi.awards(attemptId!, awards));

  const changed = data ? data.review.filter((q) => Number(marks[q.id]) !== q.awarded) : [];
  const apply = async () => {
    try { await save.mutateAsync(Object.fromEntries(changed.map((q) => [q.id, Number(marks[q.id])]))); toast.success(t("Marks updated")); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <Modal open={Boolean(attemptId)} onClose={onClose} maxWidth="max-w-2xl" title={data ? t("{name}'s paper", { name: data.student }) : "Paper"}
      description={data ? t("Attempt {n} · {score} / {max}{late}", { n: data.attempt.number, score: data.attempt.score, max: data.attempt.maxScore, late: data.attempt.timedOut ? ` · ${t("timed out")}` : "" }) : undefined}
      footer={<><Button variant="secondary" onClick={onClose}>Close</Button><Button onClick={() => void apply()} disabled={changed.length === 0} loading={save.isPending}>Save marks</Button></>}>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {data && (
        <ol className="space-y-4">
          {data.review.map((q, i) => (
            <li key={q.id} className="space-y-2 rounded-card border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium text-fg">{i + 1}. {q.text}</p>
                <label className="flex shrink-0 items-center gap-1.5 text-sm text-fg-muted">
                  <span className="sr-only">{t("Marks for question {n}", { n: i + 1 })}</span>
                  <input type="number" min={0} max={q.points} step="0.5" value={marks[q.id] ?? ""} onChange={(e) => setMarks((m) => ({ ...m, [q.id]: e.target.value }))} className="w-16 rounded-control border border-line bg-surface px-2 py-1 text-right text-sm tabular-nums" /> / {q.points}
                </label>
              </div>
              {q.type === "short" ? (
                <p className="text-sm text-fg-muted">{t("Their answer")}: <span className="text-fg">{q.yourAnswer || t("(blank)")}</span> · {t("Accepted")}: {q.accepted?.join(", ")}</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {q.options.map((o) => (
                    <li key={o.id} className={cn("rounded-control px-2 py-1", o.correct && "bg-success-soft text-success", o.chosen && !o.correct && "bg-danger-soft text-danger")}>
                      {o.text}{o.chosen ? ` · ${t("chosen")}` : ""}{o.correct ? ` · ${t("right answer")}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
