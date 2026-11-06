import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MyLessons } from "./MyLessons";
import { lessonAttendanceApi, type MyLesson, type SheetRow } from "./api";
import { violations } from "@/test/axe";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { _id: "t1", firstName: "Ade", lastName: "Teacher", role: "teacher" } }) }));

const slot = (name: string, s: string, e: string) => ({ _id: name, name, kind: "lesson" as const, startTime: s, endTime: e });
const base = {
  dayOfWeek: 1, class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m", name: "Mathematics" },
  teacher: { _id: "t", name: "Ade" }, room: { _id: "r", name: "Room 7A" }, cover: null, coveredAway: false, marked: null,
};
const lessons: MyLesson[] = [
  { ...base, entryId: "e1", slot: slot("Period 1", "08:00", "08:40"), marked: { total: 3, absent: 1, late: 0 } },
  { ...base, entryId: "e2", slot: slot("Period 2", "08:40", "09:20") },
  { ...base, entryId: "e3", slot: slot("Period 4", "10:45", "11:30"), coveredAway: true, cover: { _id: "x", substitute: { _id: "b", name: "Bisi Teacher" }, reason: null } },
];
const roster: SheetRow[] = [
  { studentId: "s1", studentCode: "STU-1", name: "Ada Okafor", status: null, remarks: "" },
  { studentId: "s2", studentCode: "STU-2", name: "Tunde Bello", status: null, remarks: "" },
];

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><main><MyLessons /></main></QueryClientProvider>);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: "2026-10-30", canMark: true, lessons });
  vi.spyOn(lessonAttendanceApi, "sheet").mockResolvedValue(roster.map((r) => ({ ...r })));
});

describe("MyLessons", () => {
  it("shows each lesson with its state and how many registers remain", async () => {
    renderIt();
    expect(await screen.findByText(/1 register still to take/)).toBeInTheDocument();
    expect(screen.getByText(/Taken · 1 absent/)).toBeInTheDocument();
    expect(screen.getByText(/Covered by Bisi Teacher/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Take register/ })).toHaveLength(1); // not for the covered or taken lessons
    expect(await violations()).toEqual([]);
  });

  it("won't let a register be saved until every student is marked", async () => {
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole("button", { name: /Take register/ }));
    const dialog = await screen.findByRole("dialog", { name: /Mathematics · Year 7 Gold/ });
    await within(dialog).findByText("Ada Okafor");
    await user.click(within(dialog).getByRole("button", { name: "Save register" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("2 students are still unmarked");
  });

  it("saves marks for the exact period", async () => {
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue({} as never);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole("button", { name: /Take register/ }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Ada Okafor");

    await user.click(within(dialog).getByRole("button", { name: "Mark all present" }));
    const tunde = within(dialog).getByRole("group", { name: /Tunde Bello/ });
    await user.click(within(tunde).getByLabelText("Absent"));
    expect(within(dialog).getByText(/1 present · 0 late · 1 absent/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Save register" }));
    await waitFor(() => expect(mark).toHaveBeenCalled());
    const [ref, entries] = mark.mock.calls[0]!;
    expect(ref).toMatchObject({ classId: "c1", subjectId: "m", slotId: "Period 2" });
    expect(entries).toEqual([
      { studentId: "s1", status: "present", remarks: "" },
      { studentId: "s2", status: "absent", remarks: "" },
    ]);
  });

  it("explains an empty day", async () => {
    vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: "2026-10-31", canMark: true, lessons: [] });
    renderIt();
    expect(await screen.findByText(/No lessons on/)).toBeInTheDocument();
  });

  it("disables registers for dates that haven't happened", async () => {
    vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: "2099-01-01", canMark: false, lessons });
    renderIt();
    expect(await screen.findByRole("button", { name: /Take register/ })).toBeDisabled();
  });
});
