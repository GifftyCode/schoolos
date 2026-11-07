import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { quizApi } from "@/api/quizApi";
import type { AnswerInput, Paper, StudentResult } from "@/types/quizzes";
import { ResultView } from "./ResultView";

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };

/** Taking a quiz: a timer from the server's clock, answers saved as you go, submitted automatically if time runs out. */
export default function TakeQuiz() {
  const { attemptId = "" } = useParams();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["quizzes", "paper", attemptId], queryFn: () => quizApi.paper(attemptId), staleTime: Infinity, refetchOnMount: "always" });
  if (isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  return data.done ? <ResultView title={data.title} result={data.result} /> : <Paper key={attemptId} attemptId={attemptId} paper={data} />;
}

function Paper({ attemptId, paper }: { attemptId: string; paper: Paper }) {
  const t = useT();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<Record<string, AnswerInput>>(() => Object.fromEntries(paper.answers.map((a) => [a.questionId, { questionId: a.questionId, selected: a.selected, text: a.text }])));
  const [result, setResult] = useState<StudentResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "failed">("saved");
  const [error, setError] = useState("");
  // Use the server's clock: a student's device clock can be wrong (or changed).
  const offset = useRef(new Date(paper.serverNow).getTime() - Date.now());
  const deadline = paper.attempt.deadline ? new Date(paper.attempt.deadline).getTime() : null;
  const [left, setLeft] = useState<number | null>(deadline ? deadline - (Date.now() + offset.current) : null);
  const latest = useRef(answers);
  latest.current = answers;
  const finished = useRef(false);

  const list = useMemo(() => Object.values(answers), [answers]);
  const save = useCallback(async () => {
    if (finished.current) return;
    setSaveState("saving");
    try { await quizApi.save(attemptId, Object.values(latest.current)); setSaveState("saved"); } catch { setSaveState("failed"); }
  }, [attemptId]);

  // Save a moment after the last change.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaveState("saving");
    const id = setTimeout(() => void save(), 1200);
    return () => clearTimeout(id);
  }, [list, save]);

  const submit = useCallback(async (auto = false) => {
    if (finished.current) return;
    finished.current = true;
    setSubmitting(true);
    try {
      const r = await quizApi.submit(attemptId, Object.values(latest.current));
      setResult(r.result);
      if (auto) toast.info(t("Time is up. Your answers were submitted."));
    } catch (err) {
      finished.current = false;
      setError(getErrorMessage(err));
    } finally { setSubmitting(false); }
  }, [attemptId, t]);

  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => {
      const remaining = deadline - (Date.now() + offset.current);
      setLeft(remaining);
      if (remaining <= 0) { clearInterval(id); void submit(true); }
    }, 1000);
    return () => clearInterval(id);
  }, [deadline, submit]);

  if (result) return (
    <div className="space-y-4">
      <ResultView title={paper.quiz.title} result={result} />
      <Button variant="secondary" onClick={() => navigate("/dashboard/quizzes")}>Back to quizzes</Button>
    </div>
  );

  const set = (q: Paper["questions"][number], patch: Partial<AnswerInput>) => setAnswers((a) => ({ ...a, [q.id]: { selected: [], text: "", ...a[q.id], ...patch, questionId: q.id } }));
  const answered = paper.questions.filter((q) => { const a = answers[q.id]; return q.type === "short" ? Boolean(a?.text?.trim()) : Boolean(a?.selected?.length); }).length;
  const unanswered = paper.questions.length - answered;
  const urgent = left !== null && left < 5 * 60_000;

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface/95 px-4 py-3 shadow-soft backdrop-blur">
        <div>
          <h2 className="font-display text-lg font-medium text-fg">{paper.quiz.title}</h2>
          <p className="text-xs text-fg-muted">{t("{done} of {total} answered", { done: answered, total: paper.questions.length })} · <span aria-live="polite">{saveState === "saving" ? t("Saving…") : saveState === "failed" ? t("Not saved, check your connection") : t("All changes saved")}</span></p>
        </div>
        {left !== null && (
          <p role="timer" aria-label={t("Time left")} className={cn("flex items-center gap-2 font-mono text-lg tabular-nums", urgent ? "text-danger" : "text-fg")}><Clock className="h-5 w-5" aria-hidden="true" /> {clock(left)}</p>
        )}
      </div>

      {paper.quiz.instructions && <Alert type="info">{paper.quiz.instructions}</Alert>}
      {error && <Alert type="error">{error}</Alert>}

      <ol className="space-y-4">
        {paper.questions.map((q, i) => {
          const a = answers[q.id];
          return (
            <li key={q.id}>
              <Card>
                <CardContent>
                  <fieldset className="space-y-3">
                    <legend className="flex w-full items-start justify-between gap-3 font-medium text-fg"><span>{i + 1}. {q.text}</span><span className="shrink-0 text-xs text-fg-subtle">{t(q.points === 1 ? "{n} mark" : "{n} marks", { n: q.points })}</span></legend>
                    {q.type === "short" ? (
                      <input type="text" aria-label={t("Your answer")} maxLength={500} value={a?.text ?? ""} onChange={(e) => set(q, { text: e.target.value })} className="w-full rounded-control border border-line bg-surface px-3.5 py-2.5 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40" />
                    ) : (
                      <div className="space-y-2">
                        {q.type === "multiple" && <p className="text-xs text-fg-subtle">{t("Choose all that apply")}</p>}
                        {q.options.map((o) => {
                          const checked = a?.selected?.includes(o.id) ?? false;
                          return (
                            <label key={o.id} className={cn("flex cursor-pointer items-center gap-3 rounded-control border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus", checked ? "border-accent bg-accent-soft/50" : "border-line hover:bg-sunken")}>
                              <input type={q.type === "multiple" ? "checkbox" : "radio"} name={`q-${q.id}`} checked={checked} className="h-4 w-4 accent-[var(--color-primary)]"
                                onChange={() => set(q, { selected: q.type === "multiple" ? (checked ? (a?.selected ?? []).filter((x) => x !== o.id) : [...(a?.selected ?? []), o.id]) : [o.id] })} />
                              <span className="text-fg">{o.text}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">{unanswered > 0 ? t(unanswered === 1 ? "1 question is unanswered." : "{n} questions are unanswered.", { n: unanswered }) : t("Every question is answered.")}</p>
        <Button loading={submitting} onClick={() => { if (unanswered === 0 || window.confirm(t("Submit with {n} unanswered? You can't change your answers afterwards.", { n: unanswered }))) void submit(false); }}>Submit answers</Button>
      </div>
    </div>
  );
}
