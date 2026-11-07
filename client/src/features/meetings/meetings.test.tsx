import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { violations } from "@/test/axe";
import type { ChildSessions, MeetingSession } from "@/types/meetings";

const api = vi.hoisted(() => ({ mine: vi.fn(), create: vi.fn(), cancel: vi.fn(), available: vi.fn(), book: vi.fn(), unbook: vi.fn() }));
vi.mock("@/api/meetingApi", () => ({ meetingApi: api }));

import { ParentMeetings } from "./ParentMeetings";
import { HostMeetings } from "./HostMeetings";

const day = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const session = (over: Partial<MeetingSession> = {}): MeetingSession => ({
  _id: "s1", title: "Parent-teacher meetings", date: day, startTime: "14:00", endTime: "14:30", slotMinutes: 15, mode: "in_person", location: "Room 12", onlineLink: "", status: "open",
  teacher: { id: "t1", name: "Ade Tutor" }, teacherLabel: "Class teacher", booked: 1, total: 2,
  slots: [{ start: "14:00", end: "14:15", booked: true }, { start: "14:15", end: "14:30", booked: false }], ...over,
});
const kids = (sessions: MeetingSession[]): ChildSessions[] => [{ student: { id: "k1", name: "Ada Eze", className: "Year 7" }, sessions }];
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe("parent booking", () => {
  it("shows free and taken times, books a free one with a note, and passes axe", async () => {
    api.available.mockResolvedValue(kids([session()]));
    api.book.mockResolvedValue(null);
    const user = userEvent.setup();
    const { container } = wrap(<ParentMeetings />);
    expect(await screen.findByText(/Ade Tutor · Class teacher/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "14:00, already taken" })).toBeDisabled();
    expect(await violations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Book 14:15" }));
    await user.type(await screen.findByLabelText(/What would you like to talk about/), "Reading");
    await user.click(screen.getByRole("button", { name: "Book this time" }));
    await waitFor(() => expect(api.book).toHaveBeenCalledWith("s1", { studentId: "k1", start: "14:15", note: "Reading" }));
  });

  it("shows the parent's own meeting with the online link, and lets them cancel it", async () => {
    api.available.mockResolvedValue(kids([session({ mode: "online", onlineLink: "https://meet.example.com/abc", slots: [{ start: "14:00", end: "14:15", booked: true, mine: true, student: "Ada Eze" }] })]));
    api.unbook.mockResolvedValue(null);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    wrap(<ParentMeetings />);
    expect(await screen.findByText("You have 1 meeting booked for Ada Eze.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the online meeting" })).toHaveAttribute("href", "https://meet.example.com/abc");
    await user.click(screen.getByRole("button", { name: "Cancel the 14:00 meeting" }));
    await waitFor(() => expect(api.unbook).toHaveBeenCalledWith("s1", { start: "14:00" }));
  });

  it("explains when no times are open", async () => {
    api.available.mockResolvedValue(kids([]));
    wrap(<ParentMeetings />);
    expect(await screen.findByText("No meeting times are open")).toBeInTheDocument();
  });

  it("shows a taken-time error from the server inside the dialog", async () => {
    api.available.mockResolvedValue(kids([session()]));
    api.book.mockRejectedValue({ response: { data: { message: "Someone just took that time. Please choose another." } }, isAxiosError: true });
    const user = userEvent.setup();
    wrap(<ParentMeetings />);
    await user.click(await screen.findByRole("button", { name: "Book 14:15" }));
    await user.click(screen.getByRole("button", { name: "Book this time" }));
    expect(await screen.findByText(/Someone just took that time/)).toBeInTheDocument();
  });
});

describe("teacher agenda", () => {
  it("lists who booked each slot, offers a new session and cancels one", async () => {
    api.mine.mockResolvedValue([session({ slots: [{ start: "14:00", end: "14:15", booked: true, parent: "Ngozi Eze", student: "Ada Eze", note: "Homework" }, { start: "14:15", end: "14:30", booked: false }] })]);
    api.create.mockResolvedValue({ id: "n", slots: 4 });
    api.cancel.mockResolvedValue(null);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    const { container } = wrap(<HostMeetings canSeeAll={false} />);
    expect(await screen.findByText(/Ngozi Eze/)).toBeInTheDocument();
    expect(screen.getByText("“Homework”")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith("s1"));
    await user.click(screen.getByRole("button", { name: "Offer meeting times" }));
    await user.click(await screen.findByRole("button", { name: "Create session" }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ startTime: "14:00", endTime: "16:00", slotMinutes: 15, mode: "in_person" })));
  });
});
