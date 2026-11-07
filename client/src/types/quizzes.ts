export type QuestionType = "single" | "multiple" | "true_false" | "short";
export type QuizStatus = "draft" | "published" | "closed";
export type ShowResults = "none" | "score" | "full";

export interface QuizSummary {
  _id: string; title: string; kind: "quiz" | "exam"; status: QuizStatus; class: { _id: string; name: string }; subject: { _id: string; name: string; code?: string };
  opensAt: string | null; closesAt: string | null; timeLimitMinutes: number | null; maxAttempts: number; showResults: ShowResults; maxScore: number;
  questionCount: number; submitted?: number; students?: number; gradebookSent: boolean;
}

export interface QuizQuestionEdit { type: QuestionType; text: string; points: number; options: string[]; correctIndexes: number[]; accepted: string[] }

export interface QuizFull extends QuizSummary {
  instructions: string; shuffleQuestions: boolean; shuffleOptions: boolean; attempts: number;
  questions: { id: string; type: QuestionType; text: string; points: number; accepted: string[]; options: { id: string; text: string; correct: boolean }[] }[];
}

export interface QuizDraft {
  classId: string; subjectId: string; title: string; instructions: string; kind: "quiz" | "exam";
  opensAt: string; closesAt: string; timeLimitMinutes: string; maxAttempts: number; shuffleQuestions: boolean; shuffleOptions: boolean; showResults: ShowResults;
  questions: QuizQuestionEdit[];
}

export interface StudentResult {
  attemptId: string; number: number; status: string; submittedAt?: string; timedOut?: boolean; released: boolean;
  score?: number; maxScore?: number; percentage?: number | null;
  review?: { id: string; type: QuestionType; text: string; points: number; awarded: number; options: { id: string; text: string; chosen: boolean; correct: boolean }[]; yourAnswer?: string; accepted?: string[] }[];
}

export interface MyQuiz {
  id: string; title: string; kind: "quiz" | "exam"; subject: string; instructions: string; opensAt: string | null; closesAt: string | null;
  timeLimitMinutes: number | null; maxAttempts: number; questionCount: number; maxScore: number; state: "upcoming" | "open" | "closed";
  attemptsUsed: number; canStart: boolean; inProgressAttemptId: string | null; last: StudentResult | null;
}

export interface Paper {
  done: false; serverNow: string; attempt: { id: string; number: number; deadline: string | null };
  quiz: { title: string; instructions: string; kind: string; maxScore: number };
  questions: { id: string; type: QuestionType; text: string; points: number; options: { id: string; text: string }[] }[];
  answers: { questionId: string; selected: string[]; text: string }[];
}
export interface PaperDone { done: true; title: string; result: StudentResult }
export interface AnswerInput { questionId: string; selected?: string[]; text?: string }

export interface QuizResultsData {
  quiz: { id: string; title: string; maxScore: number; status: QuizStatus; gradebookSent: boolean };
  rows: { student: { id: string; name: string; studentId: string }; attempts: number; inProgress: boolean; best: number | null; latest: number | null; latestAttemptId: string | null }[];
  summary: { students: number; taken: number; average: number | null; highest: number | null; lowest: number | null };
}

export interface AttemptReview {
  student: string;
  attempt: { id: string; number: number; status: string; score: number; maxScore: number; timedOut: boolean; submittedAt?: string };
  review: NonNullable<StudentResult["review"]>;
}

export interface ChildQuizResults { student: string; items: { quizId: string; title: string; kind: string; subject: string; result: StudentResult }[] }
