import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { quizApi } from "@/api/quizApi";
import { useClasses } from "@/features/timetable/hooks";
import type { QuestionType, QuizDraft, QuizFull, QuizQuestionEdit } from "@/types/quizzes";
import { useQuizAction } from "./hooks";

const blankQuestion = (type: QuestionType = "single"): QuizQuestionEdit => ({ type, text: "", points: 1, options: type === "single" || type === "multiple" ? ["", ""] : [], correctIndexes: type === "true_false" ? [0] : [], accepted: type === "short" ? [""] : [] });
const blank = (): QuizDraft => ({ classId: "", subjectId: "", title: "", instructions: "", kind: "quiz", opensAt: "", closesAt: "", timeLimitMinutes: "", maxAttempts: 1, shuffleQuestions: false, shuffleOptions: false, showResults: "score", questions: [blankQuestion()] });
const localInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");

const fromFull = (q: QuizFull): QuizDraft => ({
  classId: q.class._id, subjectId: q.subject._id, title: q.title, instructions: q.instructions, kind: q.kind, opensAt: localInput(q.opensAt), closesAt: localInput(q.closesAt),
  timeLimitMinutes: q.timeLimitMinutes ? String(q.timeLimitMinutes) : "", maxAttempts: q.maxAttempts, shuffleQuestions: q.shuffleQuestions, shuffleOptions: q.shuffleOptions, showResults: q.showResults,
  questions: q.questions.map((x) => ({ type: x.type, text: x.text, points: x.points, options: x.options.map((o) => o.text), correctIndexes: x.options.flatMap((o, i) => (o.correct ? [i] : [])), accepted: x.accepted.length ? x.accepted : [""] })),
});

/** Create or edit a quiz: settings, then the questions with their right answers. */
export function QuizBuilder({ open, quiz, onClose }: { open: boolean; quiz: QuizFull | null; onClose: () => void }) {
  const t = useT();
  const classes = useClasses();
  const [d, setD] = useState<QuizDraft>(blank);
  const locked = Boolean(quiz && quiz.attempts > 0); // students have started: questions can't change any more
  const save = useQuizAction((v: QuizDraft) => (quiz ? quizApi.update(quiz._id, v, locked) : quizApi.create(v)));
  useEffect(() => { if (open) { setD(quiz ? fromFull(quiz) : blank()); save.reset(); } }, [open, quiz]); // eslint-disable-line react-hooks/exhaustive-deps

  const subjects = useMemo(() => classes.data?.find((c) => c._id === d.classId)?.subjects ?? [], [classes.data, d.classId]);
  const total = d.questions.reduce((n, q) => n + (Number(q.points) || 0), 0);
  const set = <K extends keyof QuizDraft>(k: K, v: QuizDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setQ = (i: number, patch: Partial<QuizQuestionEdit>) => setD((x) => ({ ...x, questions: x.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));

  const changeType = (i: number, type: QuestionType) => setQ(i, { ...blankQuestion(type), text: d.questions[i]!.text, points: d.questions[i]!.points, type });
  const toggleCorrect = (i: number, idx: number) => {
    const q = d.questions[i]!;
    if (q.type === "multiple") setQ(i, { correctIndexes: q.correctIndexes.includes(idx) ? q.correctIndexes.filter((x) => x !== idx) : [...q.correctIndexes, idx] });
    else setQ(i, { correctIndexes: [idx] });
  };
  const removeOption = (i: number, idx: number) => {
    const q = d.questions[i]!;
    setQ(i, { options: q.options.filter((_, j) => j !== idx), correctIndexes: q.correctIndexes.filter((x) => x !== idx).map((x) => (x > idx ? x - 1 : x)) });
  };

  const submit = async () => {
    try { await save.mutateAsync(d); toast.success(t(quiz ? "Quiz saved" : "Quiz created. Publish it when you're ready.")); onClose(); } catch { /* shown inline */ }
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-3xl" title={quiz ? "Edit quiz" : "New quiz or exam"}
      description={t("{n} questions · {marks} marks in total", { n: d.questions.length, marks: total })}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={save.isPending}>{quiz ? "Save changes" : "Save as draft"}</Button></>}>
      <div className="space-y-5">
        {save.isError && <Alert type="error">{getErrorMessage(save.error)}</Alert>}
        {locked && <Alert type="info">Students have already started this quiz, so the questions are locked. You can still change the settings.</Alert>}

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Class" value={d.classId} disabled={Boolean(quiz)} onChange={(e) => setD((x) => ({ ...x, classId: e.target.value, subjectId: "" }))}>
            <option value="">Choose a class…</option>
            {classes.data?.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </SelectField>
          <SelectField label="Subject" value={d.subjectId} disabled={Boolean(quiz) || !d.classId} onChange={(e) => set("subjectId", e.target.value)}>
            <option value="">{d.classId ? "Choose a subject…" : "Choose a class first"}</option>
            {subjects.map((s) => <option key={s.subject._id} value={s.subject._id}>{s.subject.name}</option>)}
          </SelectField>
          <TextField label="Title" value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={160} className="sm:col-span-2" />
          <SelectField label="Type" value={d.kind} onChange={(e) => set("kind", e.target.value as "quiz" | "exam")}>
            <option value="quiz">Quiz</option>
            <option value="exam">Exam</option>
          </SelectField>
          <TextField label="Time limit in minutes (optional)" type="number" min={1} max={360} value={d.timeLimitMinutes} onChange={(e) => set("timeLimitMinutes", e.target.value)} hint="Leave empty for no timer." />
          <TextField label="Opens (optional)" type="datetime-local" value={d.opensAt} onChange={(e) => set("opensAt", e.target.value)} />
          <TextField label="Closes (optional)" type="datetime-local" value={d.closesAt} onChange={(e) => set("closesAt", e.target.value)} />
          <SelectField label="Attempts allowed" value={String(d.maxAttempts)} onChange={(e) => set("maxAttempts", Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </SelectField>
          <SelectField label="After submitting, students see" value={d.showResults} onChange={(e) => set("showResults", e.target.value as QuizDraft["showResults"])}>
            <option value="score">Their score</option>
            <option value="full">Their score and the right answers</option>
            <option value="none">Nothing yet</option>
          </SelectField>
          <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={d.shuffleQuestions} onChange={(e) => set("shuffleQuestions", e.target.checked)} /> {t("Shuffle the order of questions")}</label>
          <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={d.shuffleOptions} onChange={(e) => set("shuffleOptions", e.target.checked)} /> {t("Shuffle the answer options")}</label>
          <Textarea label="Instructions for students (optional)" rows={2} maxLength={2000} value={d.instructions} onChange={(e) => set("instructions", e.target.value)} className="sm:col-span-2" />
        </div>

        <div className="space-y-4">
          <h3 className="font-display text-lg font-medium text-fg">Questions</h3>
          {d.questions.map((q, i) => (
            <fieldset key={i} disabled={locked} className="space-y-3 rounded-card border border-line p-4">
              <legend className="px-1 text-sm font-medium text-fg">{t("Question {n}", { n: i + 1 })}</legend>
              <div className="grid gap-3 sm:grid-cols-[1fr_10rem_6rem]">
                <Textarea label="Question" rows={2} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} maxLength={1500} />
                <SelectField label="Kind" value={q.type} onChange={(e) => changeType(i, e.target.value as QuestionType)}>
                  <option value="single">One right answer</option>
                  <option value="multiple">Several right answers</option>
                  <option value="true_false">True or false</option>
                  <option value="short">Short answer</option>
                </SelectField>
                <TextField label="Marks" type="number" min={1} max={100} value={String(q.points)} onChange={(e) => setQ(i, { points: Number(e.target.value) })} />
              </div>

              {(q.type === "single" || q.type === "multiple") && (
                <div className="space-y-2">
                  <p className="text-xs text-fg-subtle">{t(q.type === "multiple" ? "Tick every right answer." : "Select the right answer.")}</p>
                  {q.options.map((o, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input type={q.type === "multiple" ? "checkbox" : "radio"} name={`correct-${i}`} aria-label={t("Option {n} is right", { n: idx + 1 })} className="h-4 w-4 accent-[var(--color-primary)]" checked={q.correctIndexes.includes(idx)} onChange={() => toggleCorrect(i, idx)} />
                      <input aria-label={t("Option {n}", { n: idx + 1 })} value={o} maxLength={300} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === idx ? e.target.value : x)) })} className="min-w-0 flex-1 rounded-control border border-line bg-surface px-3 py-2 text-sm focus:border-accent focus:outline-hidden focus:ring-1 focus:ring-accent/40" />
                      {q.options.length > 2 && <Button type="button" variant="ghost" size="icon" aria-label={t("Remove option {n}", { n: idx + 1 })} onClick={() => removeOption(i, idx)}><Trash2 className="h-4 w-4" /></Button>}
                    </div>
                  ))}
                  {q.options.length < 8 && <Button type="button" variant="secondary" size="sm" onClick={() => setQ(i, { options: [...q.options, ""] })}><Plus className="h-4 w-4" aria-hidden="true" /> Add an option</Button>}
                </div>
              )}
              {q.type === "true_false" && (
                <div className="flex gap-4 text-sm">
                  {["True", "False"].map((label, idx) => (
                    <label key={label} className="flex items-center gap-2"><input type="radio" name={`tf-${i}`} className="h-4 w-4 accent-[var(--color-primary)]" checked={q.correctIndexes[0] === idx} onChange={() => setQ(i, { correctIndexes: [idx] })} /> {t(label)}</label>
                  ))}
                  <span className="text-xs text-fg-subtle">{t("Choose the right answer.")}</span>
                </div>
              )}
              {q.type === "short" && (
                <Textarea label="Accepted answers (one per line)" rows={2} hint="Capitals, accents and extra spaces are ignored when marking." value={q.accepted.join("\n")} onChange={(e) => setQ(i, { accepted: e.target.value.split("\n") })} />
              )}
              {!locked && d.questions.length > 1 && <div className="text-right"><Button type="button" variant="ghost" size="sm" onClick={() => set("questions", d.questions.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t("Remove question")}</Button></div>}
            </fieldset>
          ))}
          {!locked && d.questions.length < 100 && <Button type="button" variant="secondary" onClick={() => set("questions", [...d.questions, blankQuestion()])}><Plus className="h-4 w-4" aria-hidden="true" /> Add a question</Button>}
        </div>
      </div>
    </Modal>
  );
}
