import mongoose from "mongoose";
import Quiz from "../models/Quiz.js";
import QuizAttempt from "../models/QuizAttempt.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/roles.js";
import { assertCanViewStudent, isSubjectTeacherOf } from "../utils/studentAccess.js";
import { tt } from "../utils/messages.js";
import { classFamilyUserIds } from "../services/recipients.js";
import { notifySafe } from "../services/notifications.js";
import { buildQuestions, cleanAnswers, markAttempt, questionsForTaking, resultForStudent, totalPoints } from "../services/quizzes.js";

const LEADERS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const GRACE_MS = 10_000; // network lag allowance when an answer arrives right at the deadline
const sid = (x) => String(x?._id ?? x);
const name = (u) => (u ? `${u.firstName} ${u.lastName}` : "");
const bad = (id) => !mongoose.isValidObjectId(id);

async function loadQuiz(id) {
  const quiz = bad(id) ? null : await Quiz.findById(id);
  if (!quiz) throw ApiError.notFound("Quiz not found");
  return quiz;
}
async function assertManages(user, quiz) {
  if (LEADERS.includes(user.role)) return;
  if (!(await isSubjectTeacherOf(user, quiz.class, quiz.subject))) throw ApiError.forbidden("You can only manage quizzes for subjects you teach");
}
const questionsOrThrow = (input) => {
  try { return buildQuestions(input); } catch (e) { throw ApiError.badRequest(e.message); }
};

// ── Teacher side ──────────────────────────────────────────────────────────────

const teacherView = (q, extra = {}) => ({
  _id: q._id, title: q.title, instructions: q.instructions, kind: q.kind, status: q.status, class: q.class, subject: q.subject,
  opensAt: q.opensAt, closesAt: q.closesAt, timeLimitMinutes: q.timeLimitMinutes, maxAttempts: q.maxAttempts,
  shuffleQuestions: q.shuffleQuestions, shuffleOptions: q.shuffleOptions, showResults: q.showResults, maxScore: q.maxScore,
  questionCount: q.questions.length, gradebookSent: Boolean(q.gradebook?.sentAt), createdAt: q.createdAt, ...extra,
});

// POST /api/quizzes
export const createQuiz = asyncHandler(async (req, res) => {
  const b = req.body;
  if (bad(b.classId) || bad(b.subjectId)) throw ApiError.badRequest("Choose a class and subject");
  const klass = await Class.findById(b.classId);
  const entry = klass?.subjects.find((s) => sid(s.subject) === b.subjectId);
  if (!klass || !entry) throw ApiError.badRequest("That subject isn't taught in that class");
  if (!LEADERS.includes(req.user.role) && !(await isSubjectTeacherOf(req.user, klass._id, b.subjectId))) throw ApiError.forbidden("You can only create quizzes for subjects you teach");
  const teacher = entry.teacher ?? (await Staff.findOne({ user: req.user._id }))?._id;
  if (!teacher) throw ApiError.badRequest("This subject has no teacher assigned yet");
  const questions = questionsOrThrow(b.questions ?? []);
  const quiz = await Quiz.create({
    class: klass._id, subject: b.subjectId, teacher, createdBy: req.user._id, title: b.title, instructions: b.instructions, kind: b.kind,
    opensAt: b.opensAt ?? null, closesAt: b.closesAt ?? null, timeLimitMinutes: b.timeLimitMinutes ?? null, maxAttempts: b.maxAttempts,
    shuffleQuestions: b.shuffleQuestions, shuffleOptions: b.shuffleOptions, showResults: b.showResults, questions, maxScore: totalPoints(questions),
  });
  res.status(201).json({ success: true, message: "Quiz created", data: { id: quiz._id } });
});

// GET /api/quizzes?classId=&status=   (teachers: their own; leaders: all)
export const listQuizzes = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.classId && !bad(req.query.classId)) filter.class = req.query.classId;
  if (["draft", "published", "closed"].includes(req.query.status)) filter.status = req.query.status;
  if (!LEADERS.includes(req.user.role)) {
    const staff = await Staff.findOne({ user: req.user._id });
    filter.teacher = staff?._id ?? null;
  }
  const rows = await Quiz.find(filter).sort({ createdAt: -1 }).limit(200).populate("class", "name").populate("subject", "name code");
  const counts = await QuizAttempt.aggregate([{ $match: { quiz: { $in: rows.map((r) => r._id) }, status: "submitted" } }, { $group: { _id: "$quiz", n: { $sum: 1 }, students: { $addToSet: "$student" } } }]);
  const byQuiz = new Map(counts.map((c) => [sid(c._id), c]));
  res.json({ success: true, data: { quizzes: rows.map((q) => teacherView(q, { submitted: byQuiz.get(sid(q))?.n ?? 0, students: byQuiz.get(sid(q))?.students.length ?? 0 })) } });
});

// GET /api/quizzes/:id   (the full quiz, with right answers, for whoever manages it)
export const getQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  await quiz.populate([{ path: "class", select: "name" }, { path: "subject", select: "name code" }]);
  const attempts = await QuizAttempt.countDocuments({ quiz: quiz._id });
  res.json({ success: true, data: { quiz: { ...teacherView(quiz, { attempts }), questions: quiz.questions.map((q) => ({
    id: sid(q), type: q.type, text: q.text, points: q.points, accepted: q.accepted,
    options: q.options.map((o) => ({ id: sid(o), text: o.text, correct: q.correct.some((c) => sid(c) === sid(o)) })),
  })) } } });
});

// PUT /api/quizzes/:id
export const updateQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  const b = req.body;
  if (b.questions) {
    if (await QuizAttempt.exists({ quiz: quiz._id })) throw ApiError.conflict("Students have already started this quiz, so its questions can't be changed.");
    quiz.questions = questionsOrThrow(b.questions);
    quiz.maxScore = totalPoints(quiz.questions);
  }
  for (const k of ["title", "instructions", "kind", "opensAt", "closesAt", "timeLimitMinutes", "maxAttempts", "shuffleQuestions", "shuffleOptions", "showResults"]) {
    if (b[k] !== undefined) quiz[k] = b[k];
  }
  if (quiz.opensAt && quiz.closesAt && quiz.closesAt <= quiz.opensAt) throw ApiError.badRequest("It must close after it opens");
  await quiz.save();
  res.json({ success: true, message: "Quiz saved" });
});

// POST /api/quizzes/:id/publish
export const publishQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  if (quiz.status === "published") return res.json({ success: true, message: "Already published" });
  if (quiz.questions.length === 0) throw ApiError.badRequest("Add at least one question before publishing");
  quiz.status = "published";
  quiz.publishedAt = quiz.publishedAt ?? new Date();
  await quiz.save();
  await notifySafe({
    users: await classFamilyUserIds(quiz.class), category: "assignments",
    title: tt("New {kind}: {title}", { kind: tt(quiz.kind === "exam" ? "exam" : "quiz"), title: quiz.title }),
    body: tt("A new {kind} is available online. Open Quizzes to take it.", { kind: tt(quiz.kind === "exam" ? "exam" : "quiz") }),
    link: "/dashboard/quizzes", dedupeKey: `quiz:${quiz._id}`,
  });
  res.json({ success: true, message: "Quiz published" });
});

/** Mark and close every attempt still open (used when a quiz closes, or a student's time is up). */
async function finalise(quiz, attempt, { timedOut = false } = {}) {
  if (attempt.status === "submitted") return attempt;
  const marked = markAttempt(quiz, attempt);
  const res = await QuizAttempt.findOneAndUpdate(
    { _id: attempt._id, status: "in_progress" },
    { $set: { status: "submitted", submittedAt: new Date(), timedOut, answers: marked.answers, score: marked.score, maxScore: marked.maxScore } },
    { new: true }
  );
  return res ?? (await QuizAttempt.findById(attempt._id));
}

// POST /api/quizzes/:id/close
export const closeQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  quiz.status = "closed";
  await quiz.save();
  for (const a of await QuizAttempt.find({ quiz: quiz._id, status: "in_progress" })) await finalise(quiz, a, { timedOut: true });
  res.json({ success: true, message: "Quiz closed" });
});

// POST /api/quizzes/:id/reopen
export const reopenQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  if (quiz.status === "closed") { quiz.status = "published"; await quiz.save(); }
  res.json({ success: true, message: "Quiz reopened" });
});

// DELETE /api/quizzes/:id   (only if nobody has started it)
export const deleteQuiz = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  if (await QuizAttempt.exists({ quiz: quiz._id })) throw ApiError.conflict("Students have started this quiz. Close it instead of deleting it.");
  await quiz.deleteOne();
  res.json({ success: true, message: "Quiz deleted" });
});

// GET /api/quizzes/:id/results
export const quizResults = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  const [students, attempts] = await Promise.all([
    Student.find({ class: quiz.class, status: "active" }).populate("user", "firstName lastName").sort({ studentId: 1 }),
    QuizAttempt.find({ quiz: quiz._id }).sort({ number: 1 }),
  ]);
  const by = new Map();
  for (const a of attempts) by.set(sid(a.student), [...(by.get(sid(a.student)) ?? []), a]);
  const rows = students.map((s) => {
    const mine = by.get(sid(s)) ?? [];
    const done = mine.filter((a) => a.status === "submitted");
    const best = done.length ? Math.max(...done.map((a) => a.score)) : null;
    return {
      student: { id: sid(s), name: name(s.user), studentId: s.studentId }, attempts: mine.length, inProgress: mine.some((a) => a.status === "in_progress"),
      best, latest: done.length ? done[done.length - 1].score : null, latestAttemptId: done.length ? sid(done[done.length - 1]) : null,
    };
  });
  const bests = rows.map((r) => r.best).filter((x) => x !== null);
  res.json({ success: true, data: {
    quiz: { id: sid(quiz), title: quiz.title, maxScore: quiz.maxScore, status: quiz.status, gradebookSent: Boolean(quiz.gradebook?.sentAt) },
    rows,
    summary: { students: rows.length, taken: bests.length, average: bests.length ? Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 10) / 10 : null, highest: bests.length ? Math.max(...bests) : null, lowest: bests.length ? Math.min(...bests) : null },
  } });
});

// GET /api/quizzes/attempts/:attemptId/review   (teacher)
export const reviewAttempt = asyncHandler(async (req, res) => {
  const attempt = bad(req.params.attemptId) ? null : await QuizAttempt.findById(req.params.attemptId);
  if (!attempt) throw ApiError.notFound("Attempt not found");
  const quiz = await loadQuiz(attempt.quiz);
  await assertManages(req.user, quiz);
  const student = await Student.findById(attempt.student).populate("user", "firstName lastName");
  res.json({ success: true, data: { student: name(student?.user), attempt: { id: sid(attempt), number: attempt.number, status: attempt.status, score: attempt.score, maxScore: attempt.maxScore, timedOut: attempt.timedOut, submittedAt: attempt.submittedAt }, review: resultForStudent({ ...quiz.toObject(), showResults: "full", questions: quiz.questions }, attempt).review ?? [] } });
});

// PATCH /api/quizzes/attempts/:attemptId/awards   (teacher: change the points for a question, e.g. a short answer that was right in spirit)
export const overrideAwards = asyncHandler(async (req, res) => {
  const attempt = bad(req.params.attemptId) ? null : await QuizAttempt.findById(req.params.attemptId);
  if (!attempt) throw ApiError.notFound("Attempt not found");
  const quiz = await loadQuiz(attempt.quiz);
  await assertManages(req.user, quiz);
  if (attempt.status !== "submitted") throw ApiError.badRequest("That attempt hasn't been submitted yet");
  const points = new Map(quiz.questions.map((q) => [sid(q), q.points]));
  for (const [qid, value] of Object.entries(req.body.awards)) {
    if (!points.has(qid)) throw ApiError.badRequest("Unknown question");
    if (value > points.get(qid)) throw ApiError.badRequest(`A question is worth at most ${points.get(qid)} points`);
    const a = attempt.answers.find((x) => sid(x.question) === qid);
    if (a) { a.awarded = value; a.overridden = true; } else attempt.answers.push({ question: qid, selected: [], awarded: value, overridden: true });
  }
  attempt.score = attempt.answers.reduce((n, a) => n + a.awarded, 0);
  await attempt.save();
  res.json({ success: true, message: "Marks updated", data: { score: attempt.score, maxScore: attempt.maxScore } });
});

// POST /api/quizzes/:id/gradebook   (send each student's score to the gradebook as an assessment, for the usual moderation)
export const sendToGradebook = asyncHandler(async (req, res) => {
  const quiz = await loadQuiz(req.params.id);
  await assertManages(req.user, quiz);
  if (quiz.gradebook?.sentAt) throw ApiError.conflict("These scores have already been sent to the gradebook.");
  if (quiz.status !== "closed") throw ApiError.badRequest("Close the quiz first, so every score is final.");
  const klass = await Class.findById(quiz.class);
  const settings = await SchoolSettings.getSettings();
  const year = settings.academicYears.id(klass.academicYearId);
  const term = year?.terms.id(req.body.termId);
  if (!year || !term) throw ApiError.badRequest("Choose a term of this class's academic year");
  const attempts = await QuizAttempt.find({ quiz: quiz._id, status: "submitted" }).sort({ number: 1 });
  const pick = new Map();
  for (const a of attempts) {
    const cur = pick.get(sid(a.student));
    if (!cur || (req.body.use === "latest" ? true : a.score > cur.score)) pick.set(sid(a.student), a);
  }
  if (pick.size === 0) throw ApiError.badRequest("Nobody has submitted this quiz yet.");
  const assessment = await Assessment.create({
    class: quiz.class, subject: quiz.subject, teacher: quiz.teacher, createdBy: req.user._id,
    academicYearId: year._id, academicYearLabel: year.label, termId: term._id, termLabel: term.name,
    name: quiz.title, type: quiz.kind === "exam" ? "exam" : "quiz", maxScore: quiz.maxScore, weight: 100,
  });
  await Result.insertMany([...pick.values()].map((a) => ({ assessment: assessment._id, student: a.student, score: a.score, comment: "Marked online", gradedBy: req.user._id })));
  quiz.gradebook = { assessment: assessment._id, sentAt: new Date() };
  await quiz.save();
  res.json({ success: true, message: `Sent ${pick.size} scores to the gradebook`, data: { assessmentId: assessment._id, scores: pick.size } });
});

// ── Student side ──────────────────────────────────────────────────────────────

async function myStudent(user) {
  const s = await Student.findOne({ user: user._id, status: "active" });
  if (!s) throw ApiError.badRequest("Your student profile isn't set up yet.");
  return s;
}
const stateOf = (q, now = new Date()) => (q.status === "closed" || (q.closesAt && now > q.closesAt) ? "closed" : q.opensAt && now < q.opensAt ? "upcoming" : "open");

// GET /api/quizzes/mine
export const myQuizzes = asyncHandler(async (req, res) => {
  const student = await myStudent(req.user);
  const quizzes = await Quiz.find({ class: student.class, status: { $in: ["published", "closed"] } }).sort({ createdAt: -1 }).limit(100).populate("subject", "name");
  const attempts = await QuizAttempt.find({ student: student._id, quiz: { $in: quizzes.map((q) => q._id) } }).sort({ number: 1 });
  const by = new Map();
  for (const a of attempts) by.set(sid(a.quiz), [...(by.get(sid(a.quiz)) ?? []), a]);
  const items = [];
  for (const q of quizzes) {
    let mine = by.get(sid(q)) ?? [];
    for (let i = 0; i < mine.length; i++) {
      if (mine[i].status === "in_progress" && mine[i].deadline && new Date() > new Date(mine[i].deadline.getTime() + GRACE_MS)) mine[i] = await finalise(q, mine[i], { timedOut: true });
    }
    const done = mine.filter((a) => a.status === "submitted");
    const state = stateOf(q);
    if (state === "closed" && mine.length === 0) continue; // a closed quiz you never opened is just noise
    const last = done[done.length - 1];
    items.push({
      id: sid(q), title: q.title, kind: q.kind, subject: q.subject?.name ?? "", instructions: q.instructions, opensAt: q.opensAt, closesAt: q.closesAt,
      timeLimitMinutes: q.timeLimitMinutes, maxAttempts: q.maxAttempts, questionCount: q.questions.length, maxScore: q.maxScore, state,
      attemptsUsed: mine.length, canStart: state === "open" && (mine.some((a) => a.status === "in_progress") || mine.length < q.maxAttempts),
      inProgressAttemptId: sid(mine.find((a) => a.status === "in_progress")) || null,
      last: last ? resultForStudent(q, last) : null,
    });
  }
  res.json({ success: true, data: { quizzes: items } });
});

const deadlineFor = (quiz, startedAt) => {
  const ends = [quiz.closesAt, quiz.timeLimitMinutes ? new Date(startedAt.getTime() + quiz.timeLimitMinutes * 60_000) : null].filter(Boolean).map((d) => d.getTime());
  return ends.length ? new Date(Math.min(...ends)) : null;
};

// POST /api/quizzes/:id/start
export const startAttempt = asyncHandler(async (req, res) => {
  const student = await myStudent(req.user);
  const quiz = await loadQuiz(req.params.id);
  if (sid(quiz.class) !== sid(student.class) || quiz.status === "draft") throw ApiError.notFound("Quiz not found");
  const open = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id, status: "in_progress" });
  if (open) {
    if (open.deadline && new Date() > new Date(open.deadline.getTime() + GRACE_MS)) await finalise(quiz, open, { timedOut: true });
    else return res.json({ success: true, data: { attemptId: open._id, resumed: true } });
  }
  const state = stateOf(quiz);
  if (state === "upcoming") throw ApiError.badRequest("This quiz hasn't opened yet.");
  if (state === "closed") throw ApiError.badRequest("This quiz has closed.");
  const used = await QuizAttempt.countDocuments({ quiz: quiz._id, student: student._id });
  if (used >= quiz.maxAttempts) throw ApiError.badRequest("You've used all your attempts.");
  const now = new Date();
  try {
    const attempt = await QuizAttempt.create({ quiz: quiz._id, student: student._id, user: req.user._id, number: used + 1, startedAt: now, deadline: deadlineFor(quiz, now), seed: Math.floor(Math.random() * 2 ** 31), maxScore: quiz.maxScore });
    res.status(201).json({ success: true, data: { attemptId: attempt._id, resumed: false } });
  } catch (err) {
    if (err?.code !== 11000) throw err; // two taps at once: reuse the attempt that won
    const won = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id, status: "in_progress" });
    if (!won) throw ApiError.conflict("Please try again.");
    res.json({ success: true, data: { attemptId: won._id, resumed: true } });
  }
});

async function myAttempt(user, id) {
  const attempt = bad(id) ? null : await QuizAttempt.findById(id);
  if (!attempt || sid(attempt.user) !== sid(user)) throw ApiError.notFound("Attempt not found");
  const quiz = await loadQuiz(attempt.quiz);
  return { attempt, quiz };
}
const expired = (a) => a.deadline && new Date() > new Date(a.deadline.getTime() + GRACE_MS);

// GET /api/quizzes/attempts/:attemptId
export const getAttempt = asyncHandler(async (req, res) => {
  let { attempt, quiz } = await myAttempt(req.user, req.params.attemptId);
  if (attempt.status === "in_progress" && expired(attempt)) attempt = await finalise(quiz, attempt, { timedOut: true });
  if (attempt.status === "submitted") return res.json({ success: true, data: { done: true, title: quiz.title, result: resultForStudent(quiz, attempt) } });
  res.json({ success: true, data: {
    done: false, serverNow: new Date(), attempt: { id: sid(attempt), number: attempt.number, deadline: attempt.deadline },
    quiz: { title: quiz.title, instructions: quiz.instructions, kind: quiz.kind, maxScore: quiz.maxScore },
    questions: questionsForTaking(quiz, attempt),
    answers: attempt.answers.map((a) => ({ questionId: sid(a.question), selected: a.selected.map(sid), text: a.text ?? "" })),
  } });
});

// PUT /api/quizzes/attempts/:attemptId/answers   (autosave)
export const saveAnswers = asyncHandler(async (req, res) => {
  const { attempt, quiz } = await myAttempt(req.user, req.params.attemptId);
  if (attempt.status !== "in_progress") throw ApiError.conflict("This attempt has already been submitted.");
  if (expired(attempt)) { await finalise(quiz, attempt, { timedOut: true }); throw ApiError.conflict("Time is up. Your saved answers were submitted."); }
  await QuizAttempt.updateOne({ _id: attempt._id, status: "in_progress" }, { $set: { answers: cleanAnswers(quiz, req.body.answers) } });
  res.json({ success: true, data: { savedAt: new Date() } });
});

// POST /api/quizzes/attempts/:attemptId/submit
export const submitAttempt = asyncHandler(async (req, res) => {
  const { attempt, quiz } = await myAttempt(req.user, req.params.attemptId);
  if (attempt.status === "submitted") return res.json({ success: true, data: { result: resultForStudent(quiz, attempt) } });
  const late = expired(attempt);
  if (req.body.answers && !late) { attempt.answers = cleanAnswers(quiz, req.body.answers); await attempt.save(); }
  const done = await finalise(quiz, attempt, { timedOut: late });
  res.json({ success: true, message: "Submitted", data: { result: resultForStudent(quiz, done) } });
});

// GET /api/quizzes/child/:studentId   (a parent, or the student: submitted attempts with whatever the quiz lets them see)
export const childResults = asyncHandler(async (req, res) => {
  const student = bad(req.params.studentId) ? null : await Student.findById(req.params.studentId).populate("user", "firstName lastName").populate("guardians.parent", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  const attempts = await QuizAttempt.find({ student: student._id, status: "submitted" }).sort({ submittedAt: -1 }).limit(50);
  const quizzes = await Quiz.find({ _id: { $in: attempts.map((a) => a.quiz) } }).populate("subject", "name");
  const qById = new Map(quizzes.map((q) => [sid(q), q]));
  const items = attempts.flatMap((a) => {
    const q = qById.get(sid(a.quiz));
    if (!q) return [];
    const { review, ...result } = resultForStudent(q, a); // parents see the mark, not the paper
    void review;
    return [{ quizId: sid(q), title: q.title, kind: q.kind, subject: q.subject?.name ?? "", result }];
  });
  res.json({ success: true, data: { student: name(student.user), items } });
});
