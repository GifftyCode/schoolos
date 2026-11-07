import { z } from "zod";

const when = z.preprocess((v) => (v === "" || v === null ? null : v), z.coerce.date().nullable());

const question = z.object({
  type: z.enum(["single", "multiple", "true_false", "short"]),
  text: z.string().trim().min(1, "Write the question").max(1500),
  points: z.coerce.number().int().min(1).max(100).default(1),
  options: z.array(z.string().trim().max(300)).max(8).optional(),
  correctIndexes: z.array(z.coerce.number().int().min(0)).max(8).optional(),
  accepted: z.array(z.string().trim().max(200)).max(10).optional(),
});

const settings = {
  title: z.string().trim().min(2, "Give the quiz a title").max(160),
  instructions: z.string().trim().max(2000).optional(),
  kind: z.enum(["quiz", "exam"]).default("quiz"),
  opensAt: when.optional(),
  closesAt: when.optional(),
  timeLimitMinutes: z.preprocess((v) => (v === "" || v === null ? null : v), z.coerce.number().int().min(1).max(360).nullable()).optional(),
  maxAttempts: z.coerce.number().int().min(1).max(5).default(1),
  shuffleQuestions: z.boolean().default(false),
  shuffleOptions: z.boolean().default(false),
  showResults: z.enum(["none", "score", "full"]).default("score"),
};
const windowOk = (v, ctx) => {
  if (v.opensAt && v.closesAt && v.closesAt <= v.opensAt) ctx.addIssue({ code: "custom", path: ["closesAt"], message: "It must close after it opens" });
};

export const createQuizSchema = z.object({
  classId: z.string().min(1, "Choose a class"),
  subjectId: z.string().min(1, "Choose a subject"),
  ...settings,
  questions: z.array(question).max(100).default([]),
}).superRefine(windowOk);

export const updateQuizSchema = z.object({
  ...Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, v.optional()])),
  questions: z.array(question).max(100).optional(),
}).superRefine(windowOk);

const answer = z.object({
  questionId: z.string().min(1),
  selected: z.array(z.string()).max(8).optional(),
  text: z.string().max(500).optional(),
});
export const answersSchema = z.object({ answers: z.array(answer).max(100) });
export const submitSchema = z.object({ answers: z.array(answer).max(100).optional() });

export const awardsSchema = z.object({ awards: z.record(z.string(), z.coerce.number().min(0).max(100)) });
export const gradebookSchema = z.object({ termId: z.string().min(1, "Choose the term"), use: z.enum(["best", "latest"]).default("best") });
