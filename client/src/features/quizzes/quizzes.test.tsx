import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { violations } from "@/test/axe";
import type { MyQuiz, Paper, QuizSummary } from "@/types/quizzes";

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), publish: vi.fn(), close: vi.fn(), reopen: vi.fn(), remove: vi.fn(), results: vi.fn(), review: vi.fn(), awards: vi.fn(), gradebook: vi.fn(), mine: vi.fn(), start: vi.fn(), paper: vi.fn(), save: vi.fn(), submit: vi.fn(), child: vi.fn() }));
vi.mock("@/api/quizApi", () => ({ quizApi: api, toPayload: (d: unknown) => d }));
vi.mock("@/features/timetable/hooks", () => ({ useClasses: () => ({ data: [{ _id: "c1", name: "Year 7", yearGroup: "Y7", academicYearId: "y1", subjects: [{ subject: { _id: "s1", name: "Mathematics" }, teacher: null }] }] }) }));
vi.mock("@/api/settingsApi", () => ({ settingsApi: { get: vi.fn().mockResolvedValue({ data: { settings: { academicYears: [{ _id: "y1", label: "2026/2027", terms: [{ _id: "t1", name: "Term 1" }] }] } } }) } }));

import TakeQuiz from "./TakeQuiz";
import { StudentQuizzes } from "./StudentQuizzes";
import { TeacherQuizzes } from "./TeacherQuizzes";

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const paperFor = (deadlineInMs: number | null): Paper => ({
  done: false, serverNow: new Date().toISOString(), attempt: { id: "a1", number: 1, deadline: deadlineInMs === null ? null : new Date(Date.now() + deadlineInMs).toISOString() },
  quiz: { title: "Week 3 quiz", instructions: "Read carefully.", kind: "quiz", maxScore: 6 },
  questions: [
    { id: "q1", type: "single", text: "Capital of Nigeria?", points: 2, options: [{ id: "o1", text: "Lagos" }, { id: "o2", text: "Abuja" }] },
    { id: "q2", type: "multiple", text: "Which are prime?", points: 3, options: [{ id: "p1", text: "2" }, { id: "p2", text: "4" }, { id: "p3", text: "5" }] },
    { id: "q3", type: "short", text: "Largest ocean?", points: 1, options: [] },
  ],
  answers: [],
});
const mountTake = () => render(<QueryClientProvider client={client()}><MemoryRouter initialEntries={["/dashboard/quizzes/take/a1"]}><main><Routes><Route path="/dashboard/quizzes/take/:attemptId" element={<TakeQuiz />} /><Route path="/dashboard/quizzes" element={<p>Quiz list</p>} /></Routes></main></MemoryRouter></QueryClientProvider>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });
afterEach(() => { vi.useRealTimers(); });

describe("taking a quiz", () => {
  it("shows the questions with a timer, saves answers as you go, and submits", async () => {
    api.paper.mockResolvedValue(paperFor(20 * 60_000));
    api.save.mockResolvedValue({ savedAt: "now" });
    api.submit.mockResolvedValue({ result: { attemptId: "a1", number: 1, status: "submitted", released: true, score: 5, maxScore: 6, percentage: 83.3 } });
    const user = userEvent.setup();
    mountTake();
    expect(await screen.findByText("Week 3 quiz")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/00:19:5\d|00:20:00/);
    expect(await violations()).toEqual([]);
    await user.click(screen.getByLabelText("Abuja"));
    await user.click(screen.getByLabelText("2"));
    await user.click(screen.getByLabelText("5"));
    await user.type(screen.getByLabelText("Your answer"), "Pacific");
    await waitFor(() => expect(api.save).toHaveBeenCalled(), { timeout: 4000 });
    const saved = api.save.mock.calls.at(-1)![1];
    expect(saved.find((a: { questionId: string }) => a.questionId === "q2").selected).toEqual(["p1", "p3"]);
    expect(screen.getByText("Every question is answered.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    expect(await screen.findByText(/5/)).toBeInTheDocument();
    expect(api.submit).toHaveBeenCalledWith("a1", expect.arrayContaining([expect.objectContaining({ questionId: "q1", selected: ["o2"] })]));
  });

  it("asks before submitting with unanswered questions, and goes back if you decline", async () => {
    api.paper.mockResolvedValue(paperFor(null));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    mountTake();
    await screen.findByText("Week 3 quiz");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument(); // untimed
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    expect(confirm).toHaveBeenCalled();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it("submits by itself when the time runs out", async () => {
    api.paper.mockResolvedValue(paperFor(3000));
    api.submit.mockResolvedValue({ result: { attemptId: "a1", number: 1, status: "submitted", released: false, timedOut: true } });
    mountTake();
    await screen.findByText("Week 3 quiz");
    await waitFor(() => expect(api.submit).toHaveBeenCalled(), { timeout: 6000 });
    expect(await screen.findByText(/Your answers are in/)).toBeInTheDocument();
  });

  it("shows a finished attempt's result instead of the paper", async () => {
    api.paper.mockResolvedValue({ done: true, title: "Week 3 quiz", result: { attemptId: "a1", number: 1, status: "submitted", released: true, score: 4, maxScore: 6, percentage: 66.7, review: [{ id: "q1", type: "single", text: "Capital of Nigeria?", points: 2, awarded: 0, options: [{ id: "o1", text: "Lagos", chosen: true, correct: false }, { id: "o2", text: "Abuja", chosen: false, correct: true }] }] } });
    mountTake();
    expect(await screen.findByText("Week 3 quiz")).toBeInTheDocument();
    expect(screen.getByText("Abuja")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit answers" })).not.toBeInTheDocument();
  });
});

describe("the student's list", () => {
  const quiz = (over: Partial<MyQuiz> = {}): MyQuiz => ({ id: "z1", title: "Week 3 quiz", kind: "quiz", subject: "Mathematics", instructions: "", opensAt: null, closesAt: null, timeLimitMinutes: 20, maxAttempts: 2, questionCount: 5, maxScore: 10, state: "open", attemptsUsed: 0, canStart: true, inProgressAttemptId: null, last: null, ...over });
  const mount = () => render(<QueryClientProvider client={client()}><MemoryRouter initialEntries={["/q"]}><Routes><Route path="/q" element={<StudentQuizzes />} /><Route path="/dashboard/quizzes/take/:id" element={<p>Taking</p>} /></Routes></MemoryRouter></QueryClientProvider>);

  it("starts a quiz and opens the paper", async () => {
    api.mine.mockResolvedValue([quiz()]);
    api.start.mockResolvedValue({ attemptId: "a9", resumed: false });
    const user = userEvent.setup();
    mount();
    expect(await screen.findByText(/20 minutes/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Taking")).toBeInTheDocument();
    expect(api.start).toHaveBeenCalledWith("z1");
  });
  it("offers Continue for an unfinished attempt and hides Start when closed", async () => {
    api.mine.mockResolvedValue([quiz({ inProgressAttemptId: "a1", attemptsUsed: 1 }), quiz({ id: "z2", title: "Old one", state: "closed", canStart: false, attemptsUsed: 1, last: { attemptId: "a0", number: 1, status: "submitted", released: true, score: 7, maxScore: 10 } })]);
    mount();
    expect(await screen.findByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByText("Last score: 7 / 10")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "Start" })).toHaveLength(0);
  });
});

describe("the teacher's list", () => {
  const summary = (over: Partial<QuizSummary> = {}): QuizSummary => ({ _id: "z1", title: "Week 3 quiz", kind: "quiz", status: "draft", class: { _id: "c1", name: "Year 7" }, subject: { _id: "s1", name: "Mathematics" }, opensAt: null, closesAt: null, timeLimitMinutes: null, maxAttempts: 1, showResults: "score", maxScore: 10, questionCount: 5, gradebookSent: false, ...over });
  const mount = () => render(<QueryClientProvider client={client()}><main><TeacherQuizzes /></main></QueryClientProvider>);

  it("publishes a draft, and closing a published quiz is offered", async () => {
    api.list.mockResolvedValue([summary(), summary({ _id: "z2", title: "Published one", status: "published", students: 3, submitted: 3 })]);
    api.publish.mockResolvedValue(null);
    api.close.mockResolvedValue(null);
    const user = userEvent.setup();
    mount();
    expect(await screen.findByText("Week 3 quiz")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith("z1"));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(api.close).toHaveBeenCalledWith("z2"));
  });

  it("builds a quiz: a question with options and a right answer is sent to the server", async () => {
    api.list.mockResolvedValue([]);
    api.create.mockResolvedValue({ id: "n1" });
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "New quiz or exam" }));
    await user.selectOptions(await screen.findByLabelText("Class"), "c1");
    await user.selectOptions(screen.getByLabelText("Subject"), "s1");
    await user.type(screen.getByLabelText("Title"), "Fractions");
    await user.type(screen.getByLabelText("Question"), "What is 1/2 + 1/2?");
    await user.type(screen.getByLabelText("Option 1"), "1");
    await user.type(screen.getByLabelText("Option 2"), "2");
    await user.click(screen.getByLabelText("Option 1 is right"));
    await user.click(screen.getByRole("button", { name: "Save as draft" }));
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    const sent = api.create.mock.calls[0]![0];
    expect(sent).toMatchObject({ classId: "c1", subjectId: "s1", title: "Fractions" });
    expect(sent.questions[0]).toMatchObject({ type: "single", text: "What is 1/2 + 1/2?", options: ["1", "2"], correctIndexes: [0] });
  });
});

describe("timer helpers", () => {
  it("uses the server's clock, not the device's", async () => {
    // The server says it is 10 minutes before the deadline even though this device's clock is an hour ahead.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const serverNow = new Date(Date.now() - 3_600_000);
    api.paper.mockResolvedValue({ ...paperFor(null), serverNow: serverNow.toISOString(), attempt: { id: "a1", number: 1, deadline: new Date(serverNow.getTime() + 10 * 60_000).toISOString() } });
    mountTake();
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(await screen.findByRole("timer")).toHaveTextContent(/00:09:5\d|00:10:00/);
  });
});
