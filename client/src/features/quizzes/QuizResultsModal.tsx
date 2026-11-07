import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { quizApi } from "@/api/quizApi";
import { settingsApi } from "@/api/settingsApi";
import { useQuery } from "@tanstack/react-query";
import { useQuizAction, useQuizResults } from "./hooks";
import { AttemptReviewModal } from "./AttemptReviewModal";

/** Every student's score on one quiz, with the class figures, a way into each paper, and the gradebook hand-off. */
export function QuizResultsModal({ quizId, classAcademicYearId, onClose }: { quizId: string | null; classAcademicYearId?: string; onClose: () => void }) {
  const t = useT();
  const { data, isLoading, isError, error } = useQuizResults(quizId);
  const [review, setReview] = useState<string | null>(null);
  const [termId, setTermId] = useState("");
  const [use, setUse] = useState<"best" | "latest">("best");
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => settingsApi.get().then((r: { data: { settings: { academicYears: { _id: string; label: string; terms: { _id: string; name: string }[] }[] } } }) => r.data.settings), staleTime: 60_000, enabled: Boolean(quizId) });
  const year = settings.data?.academicYears.find((y) => y._id === classAcademicYearId);
  const send = useQuizAction(() => quizApi.gradebook(quizId!, termId, use));

  const sendToGradebook = async () => {
    try { const r = await send.mutateAsync(undefined); toast.success(t("Sent {n} scores to the gradebook", { n: r.scores })); } catch (err) { toast.error(getErrorMessage(err)); }
  };

  return (
    <>
      <Modal open={Boolean(quizId)} onClose={onClose} maxWidth="max-w-3xl" title={data ? data.quiz.title : "Results"} description={data ? t("Marked out of {max}", { max: data.quiz.maxScore }) : undefined}
        footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
        {isLoading && <Skeleton className="h-48" />}
        {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
        {data && (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
              {[["Students", data.summary.students], ["Taken", data.summary.taken], ["Average", data.summary.average ?? "—"], ["Highest", data.summary.highest ?? "—"]].map(([k, v]) => (
                <div key={String(k)} className="rounded-card border border-line p-3"><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t(String(k))}</dt><dd className="mt-1 font-display text-xl text-fg">{v}</dd></div>
              ))}
            </dl>
            <DataTable rows={data.rows} emptyMessage="No students in this class."
              columns={[
                { key: "n", header: "Student", render: (r) => <span><span className="font-medium text-fg">{r.student.name}</span> <span className="text-xs text-fg-subtle">{r.student.studentId}</span></span> },
                { key: "a", header: "Attempts", render: (r) => r.inProgress ? `${r.attempts} (${t("in progress")})` : r.attempts },
                { key: "b", header: "Best", render: (r) => r.best ?? "—" },
                { key: "l", header: "Latest", render: (r) => r.latest ?? "—" },
                { key: "r", header: <span className="sr-only">Review</span>, align: "right", render: (r) => r.latestAttemptId ? <Button size="sm" variant="secondary" onClick={() => setReview(r.latestAttemptId)} aria-label={t("Review {name}'s paper", { name: r.student.name })}>Review</Button> : null },
              ]} />
            {data.quiz.status === "closed" && !data.quiz.gradebookSent && data.summary.taken > 0 && (
              <div className="space-y-3 rounded-card border border-line p-4">
                <h3 className="font-display text-base font-medium text-fg">Send to the gradebook</h3>
                <p className="text-sm text-fg-muted">This adds the quiz to the term's assessments so it counts toward report cards after the usual approval.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <SelectField label="Term" value={termId} onChange={(e) => setTermId(e.target.value)}>
                    <option value="">Choose a term…</option>
                    {year?.terms.map((tm) => <option key={tm._id} value={tm._id}>{tm.name}</option>)}
                  </SelectField>
                  <SelectField label="Use each student's" value={use} onChange={(e) => setUse(e.target.value as "best" | "latest")}>
                    <option value="best">Best attempt</option>
                    <option value="latest">Latest attempt</option>
                  </SelectField>
                </div>
                <Button onClick={() => void sendToGradebook()} disabled={!termId} loading={send.isPending}>Send scores</Button>
              </div>
            )}
            {data.quiz.gradebookSent && <Alert type="success">These scores are in the gradebook.</Alert>}
            {data.quiz.status !== "closed" && <p className="text-xs text-fg-subtle">{t("Close the quiz to send its scores to the gradebook.")}</p>}
          </div>
        )}
      </Modal>
      <AttemptReviewModal attemptId={review} onClose={() => setReview(null)} />
    </>
  );
}
