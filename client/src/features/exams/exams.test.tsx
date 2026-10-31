import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExamTimetable } from "./ExamTimetable";
import { ModerationQueue } from "./ModerationQueue";
import { examApi, type ModerationItem, type Sitting } from "./api";
import { violations } from "@/test/axe";

vi.mock("@/features/timetable/hooks", () => ({
  useTerms: () => ({ data: { terms: [{ id: "t1", label: "2026/2027 · Term 1", yearId: "y1", start: "", end: "" }], defaultTermId: "t1" } }),
  useClasses: () => ({ data: [{ _id: "c1", name: "Year 7 Gold", academicYearId: "y1", subjects: [] }] }),
}));
// The marks dialog is covered by its own tests; keep it out of these.
vi.mock("@/components/dashboard/ResultsEntryModal", () => ({ ResultsEntryModal: () => <div role="dialog" aria-label="marks" /> }));

const future = new Date(Date.now() + 5 * 86400000).toLocaleDateString("en-CA");
const past = new Date(Date.now() - 5 * 86400000).toLocaleDateString("en-CA");
const sitting = (id: string, date: string, extra: Partial<Sitting> = {}): Sitting => ({
  _id: id, date, startTime: "09:00", endTime: "11:00", notes: "Calculators allowed",
  assessment: { _id: `a-${id}`, name: "End of term exam", type: "exam", maxScore: 100, status: "open" },
  class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m", name: "Mathematics" }, termId: "t1",
  room: { _id: "r1", name: "Main Hall" }, invigilators: [{ _id: "s1", name: "Chika Teacher" }], invigilating: false, ...extra,
});

function renderIt(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><main>{ui}</main></QueryClientProvider>);
}
beforeEach(() => vi.restoreAllMocks());

describe("ExamTimetable", () => {
  it("shows families only upcoming exams (without invigilators) until they ask for past ones", async () => {
    vi.spyOn(examApi, "sittings").mockResolvedValue([sitting("1", future, { invigilators: undefined }), sitting("2", past, { invigilators: undefined, subject: { _id: "e", name: "English" } })]);
    const user = userEvent.setup();
    renderIt(<ExamTimetable canManage={false} />);
    expect(await screen.findByText(/Mathematics · Year 7 Gold/)).toBeInTheDocument();
    expect(screen.queryByText(/English · Year 7 Gold/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Invigilators/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Include past exams" }));
    expect(await screen.findByText(/English · Year 7 Gold/)).toBeInTheDocument();
  });

  it("flags the sittings a teacher invigilates", async () => {
    vi.spyOn(examApi, "sittings").mockResolvedValue([sitting("1", future, { invigilating: true })]);
    renderIt(<ExamTimetable canManage={false} />);
    expect(await screen.findByText("You invigilate")).toBeInTheDocument();
  });

  it("explains an empty timetable differently for staff and families", async () => {
    vi.spyOn(examApi, "sittings").mockResolvedValue([]);
    const { unmount } = renderIt(<ExamTimetable canManage={false} />);
    expect(await screen.findByText("No upcoming exams")).toBeInTheDocument();
    unmount();
    renderIt(<ExamTimetable canManage />);
    expect(await screen.findByText("No exams scheduled")).toBeInTheDocument();
  });

  it("lets leadership see invigilators, edit, and open the scheduling dialog; passes axe", async () => {
    vi.spyOn(examApi, "sittings").mockResolvedValue([sitting("1", future)]);
    vi.spyOn(examApi, "assessments").mockResolvedValue({ items: [], pagination: { total: 0 } });
    const user = userEvent.setup();
    renderIt(<ExamTimetable canManage />);
    expect(await screen.findByText(/Invigilators: Chika Teacher/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: /Schedule exam/ }));
    expect(await screen.findByRole("dialog", { name: "Schedule an exam" })).toBeInTheDocument();
  });
});

const item = (over: Partial<ModerationItem> = {}): ModerationItem => ({
  _id: "a1", name: "End of term exam", type: "exam", status: "submitted", maxScore: 100, termLabel: "Term 1", academicYearLabel: "2026/2027",
  date: new Date().toISOString(), class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m", name: "Mathematics" },
  teacher: { user: { firstName: "Ade", lastName: "Teacher" } }, resultsEntered: 28, classSize: 30, ...over,
});

describe("ModerationQueue", () => {
  beforeEach(() => vi.spyOn(examApi, "assessments").mockResolvedValue({ items: [item()], pagination: { total: 1 } }));

  it("shows what is waiting and how complete it is", async () => {
    renderIt(<ModerationQueue />);
    expect(await screen.findByText(/Mathematics · Year 7 Gold/)).toBeInTheDocument();
    expect(screen.getByText("28 of 30 marks entered")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "28 of 30 marks entered" })).toBeInTheDocument();
    expect(screen.getAllByText("Awaiting approval")).toHaveLength(2); // the filter and the item's status badge
    expect(await violations()).toEqual([]);
  });

  it("approves and publishes", async () => {
    const publish = vi.spyOn(examApi, "publish").mockResolvedValue({} as never);
    const user = userEvent.setup();
    renderIt(<ModerationQueue />);
    await user.click(await screen.findByRole("button", { name: /Approve & publish/ }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith("a1", false));
  });

  it("asks before publishing with marks missing, then publishes anyway on confirmation", async () => {
    const publish = vi.spyOn(examApi, "publish")
      .mockRejectedValueOnce({ response: { status: 409, data: { message: "2 students have no mark yet. Publish anyway to leave them blank.", details: { missing: 2 } } } })
      .mockResolvedValueOnce({} as never);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderIt(<ModerationQueue />);
    await user.click(await screen.findByRole("button", { name: /Approve & publish/ }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("2 students have no mark yet"));
    expect(publish).toHaveBeenLastCalledWith("a1", true);
  });

  it("doesn't publish when the moderator declines the missing-marks warning", async () => {
    const publish = vi.spyOn(examApi, "publish").mockRejectedValue({ response: { status: 409, data: { message: "1 student has no mark yet.", details: { missing: 1 } } } });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderIt(<ModerationQueue />);
    await user.click(await screen.findByRole("button", { name: /Approve & publish/ }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  });

  it("requires a reason before returning to the teacher", async () => {
    const ret = vi.spyOn(examApi, "returnToTeacher").mockResolvedValue({} as never);
    const user = userEvent.setup();
    renderIt(<ModerationQueue />);
    await user.click(await screen.findByRole("button", { name: /Return/ }));
    const dialog = await screen.findByRole("dialog", { name: "Return to the teacher" });
    const send = within(dialog).getByRole("button", { name: "Return with note" });
    expect(send).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/What needs fixing/), "Two scripts missing");
    expect(send).toBeEnabled();
    await user.click(send);
    await waitFor(() => expect(ret).toHaveBeenCalledWith("a1", "Two scripts missing"));
  });

  it("offers Unpublish for published results", async () => {
    vi.spyOn(examApi, "assessments").mockResolvedValue({ items: [item({ status: "published" })], pagination: { total: 1 } });
    renderIt(<ModerationQueue />);
    expect(await screen.findByRole("button", { name: /Unpublish/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });
});

afterEach(() => vi.restoreAllMocks());
