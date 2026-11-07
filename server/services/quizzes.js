import mongoose from "mongoose";

/** Lower-case, no accents, single spaces: so "  Lagos " matches "lagos" and "Côte d'Ivoire" matches "cote d'ivoire". */
export const normalise = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const sid = (x) => String(x?._id ?? x);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Turn what a teacher typed (option texts + right-answer positions) into stored questions. Throws a readable message. */
export function buildQuestions(input) {
  return input.map((q, i) => {
    const n = i + 1;
    if (q.type === "short") {
      const accepted = [...new Set((q.accepted ?? []).map((a) => a.trim()).filter(Boolean))];
      if (accepted.length === 0) throw new Error(`Question ${n}: add at least one accepted answer`);
      return { type: "short", text: q.text, points: q.points ?? 1, options: [], correct: [], accepted };
    }
    const texts = q.type === "true_false" ? ["True", "False"] : (q.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (q.type !== "true_false" && (texts.length < 2 || texts.length > 8)) throw new Error(`Question ${n}: give between 2 and 8 options`);
    if (new Set(texts.map(normalise)).size !== texts.length) throw new Error(`Question ${n}: two options are the same`);
    const idx = [...new Set(q.correctIndexes ?? [])];
    if (idx.length === 0 || idx.some((x) => x < 0 || x >= texts.length)) throw new Error(`Question ${n}: choose the right answer`);
    if (q.type !== "multiple" && idx.length !== 1) throw new Error(`Question ${n}: choose exactly one right answer`);
    const options = texts.map((text) => ({ _id: new mongoose.Types.ObjectId(), text }));
    return { type: q.type, text: q.text, points: q.points ?? 1, options, correct: idx.map((x) => options[x]._id), accepted: [] };
  });
}

export const totalPoints = (questions) => questions.reduce((n, q) => n + q.points, 0);

/** Points for one answer. Multiple choice is all-or-nothing: the chosen set must be exactly the right set. */
export function markAnswer(question, answer) {
  if (!answer) return 0;
  if (question.type === "short") return question.accepted.some((a) => normalise(a) === normalise(answer.text)) && normalise(answer.text) ? question.points : 0;
  const chosen = (answer.selected ?? []).map(sid);
  const right = question.correct.map(sid);
  return chosen.length > 0 && sameSet(chosen, right) ? question.points : 0;
}

/** Keep only answers to real questions, with real options, so junk can't be saved. */
export function cleanAnswers(quiz, answers) {
  const byId = new Map(quiz.questions.map((q) => [sid(q), q]));
  const seen = new Set();
  const out = [];
  for (const a of answers ?? []) {
    const q = byId.get(String(a.questionId));
    if (!q || seen.has(String(a.questionId))) continue;
    seen.add(String(a.questionId));
    if (q.type === "short") out.push({ question: q._id, selected: [], text: String(a.text ?? "").slice(0, 500) });
    else {
      const ok = new Set(q.options.map(sid));
      const selected = [...new Set((a.selected ?? []).map(String))].filter((x) => ok.has(x));
      out.push({ question: q._id, selected: q.type === "multiple" ? selected : selected.slice(0, 1), text: undefined });
    }
  }
  return out;
}

/** Mark every answer and total it. Answers the teacher has overridden keep their awarded points. */
export function markAttempt(quiz, attempt) {
  const byAnswer = new Map(attempt.answers.map((a) => [sid(a.question), a]));
  const answers = quiz.questions.map((q) => {
    const a = byAnswer.get(sid(q));
    const base = a ? { question: q._id, selected: a.selected, text: a.text } : { question: q._id, selected: [], text: undefined };
    return { ...base, awarded: a?.overridden ? a.awarded : markAnswer(q, a), overridden: Boolean(a?.overridden) };
  });
  return { answers, score: answers.reduce((n, a) => n + a.awarded, 0), maxScore: totalPoints(quiz.questions) };
}

/** A deterministic shuffle, so a student sees the same order if they reload. */
export function shuffled(items, seed) {
  const out = [...items];
  let s = seed >>> 0 || 1;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The questions as a student may see them while taking the quiz: no right answers, in their order. */
export function questionsForTaking(quiz, attempt) {
  const qs = quiz.shuffleQuestions ? shuffled(quiz.questions, attempt.seed) : [...quiz.questions];
  return qs.map((q, i) => ({
    id: sid(q), type: q.type, text: q.text, points: q.points,
    options: (quiz.shuffleOptions && q.type !== "true_false" ? shuffled(q.options, attempt.seed + i + 1) : q.options).map((o) => ({ id: sid(o), text: o.text })),
  }));
}

/** What a student sees once the attempt is in, following the quiz's result rules. */
export function resultForStudent(quiz, attempt) {
  const base = { attemptId: sid(attempt), number: attempt.number, status: attempt.status, submittedAt: attempt.submittedAt, timedOut: attempt.timedOut };
  if (quiz.showResults === "none") return { ...base, released: false };
  const out = { ...base, released: true, score: attempt.score, maxScore: attempt.maxScore, percentage: attempt.maxScore ? Math.round((attempt.score / attempt.maxScore) * 1000) / 10 : null };
  if (quiz.showResults !== "full") return out;
  const byAnswer = new Map(attempt.answers.map((a) => [sid(a.question), a]));
  return {
    ...out,
    review: quiz.questions.map((q) => {
      const a = byAnswer.get(sid(q));
      return {
        id: sid(q), type: q.type, text: q.text, points: q.points, awarded: a?.awarded ?? 0,
        options: q.options.map((o) => ({ id: sid(o), text: o.text, chosen: Boolean(a?.selected?.some((x) => sid(x) === sid(o))), correct: q.correct.some((c) => sid(c) === sid(o)) })),
        yourAnswer: q.type === "short" ? a?.text ?? "" : undefined,
        accepted: q.type === "short" ? q.accepted : undefined,
      };
    }),
  };
}
