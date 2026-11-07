import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { AnswerInput, AttemptReview, ChildQuizResults, MyQuiz, Paper, PaperDone, QuizDraft, QuizFull, QuizResultsData, QuizSummary, StudentResult } from "@/types/quizzes";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

/** The form's text fields become the shapes the server expects. */
export const toPayload = (d: QuizDraft) => ({
  classId: d.classId, subjectId: d.subjectId, title: d.title, instructions: d.instructions || undefined, kind: d.kind,
  opensAt: d.opensAt ? new Date(d.opensAt).toISOString() : null, closesAt: d.closesAt ? new Date(d.closesAt).toISOString() : null,
  timeLimitMinutes: d.timeLimitMinutes ? Number(d.timeLimitMinutes) : null, maxAttempts: d.maxAttempts,
  shuffleQuestions: d.shuffleQuestions, shuffleOptions: d.shuffleOptions, showResults: d.showResults,
  questions: d.questions.map((q) => ({ type: q.type, text: q.text, points: q.points, options: q.type === "short" || q.type === "true_false" ? undefined : q.options, correctIndexes: q.type === "short" ? undefined : q.correctIndexes, accepted: q.type === "short" ? q.accepted : undefined })),
});

export const quizApi = {
  list: () => unwrap<{ quizzes: QuizSummary[] }>(api.get("/quizzes")).then((d) => d.quizzes),
  get: (id: string) => unwrap<{ quiz: QuizFull }>(api.get(`/quizzes/${id}`)).then((d) => d.quiz),
  create: (d: QuizDraft) => unwrap<{ id: string }>(api.post("/quizzes", toPayload(d))),
  update: (id: string, d: Partial<QuizDraft> & { questions?: QuizDraft["questions"] }, onlySettings = false) => {
    const { classId, subjectId, ...rest } = toPayload(d as QuizDraft);
    void classId; void subjectId;
    const body = onlySettings ? { ...rest, questions: undefined } : rest;
    return unwrap<null>(api.put(`/quizzes/${id}`, body));
  },
  publish: (id: string) => unwrap<null>(api.post(`/quizzes/${id}/publish`)),
  close: (id: string) => unwrap<null>(api.post(`/quizzes/${id}/close`)),
  reopen: (id: string) => unwrap<null>(api.post(`/quizzes/${id}/reopen`)),
  remove: (id: string) => unwrap<null>(api.delete(`/quizzes/${id}`)),
  results: (id: string) => unwrap<QuizResultsData>(api.get(`/quizzes/${id}/results`)),
  review: (attemptId: string) => unwrap<AttemptReview>(api.get(`/quizzes/attempts/${attemptId}/review`)),
  awards: (attemptId: string, awards: Record<string, number>) => unwrap<{ score: number; maxScore: number }>(api.patch(`/quizzes/attempts/${attemptId}/awards`, { awards })),
  gradebook: (id: string, termId: string, use: "best" | "latest") => unwrap<{ scores: number }>(api.post(`/quizzes/${id}/gradebook`, { termId, use })),
  // students
  mine: () => unwrap<{ quizzes: MyQuiz[] }>(api.get("/quizzes/mine")).then((d) => d.quizzes),
  start: (id: string) => unwrap<{ attemptId: string; resumed: boolean }>(api.post(`/quizzes/${id}/start`)),
  paper: (attemptId: string) => unwrap<Paper | PaperDone>(api.get(`/quizzes/attempts/${attemptId}`)),
  save: (attemptId: string, answers: AnswerInput[]) => unwrap<{ savedAt: string }>(api.put(`/quizzes/attempts/${attemptId}/answers`, { answers })),
  submit: (attemptId: string, answers?: AnswerInput[]) => unwrap<{ result: StudentResult }>(api.post(`/quizzes/attempts/${attemptId}/submit`, { answers })),
  child: (studentId: string) => unwrap<ChildQuizResults>(api.get(`/quizzes/child/${studentId}`)),
};
