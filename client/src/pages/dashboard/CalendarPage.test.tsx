import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CalendarPage from "./CalendarPage";
import { calendarApi } from "@/api/calendarApi";
import { violations } from "@/test/axe";
import type { CalendarEvent } from "@/types/calendar";
import type { User } from "@/types/auth";

let role: User["role"] = "admin";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "1", firstName: "Ada", lastName: "Obi", email: "a@b.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));
// The class list powers the audience pickers; keep it offline.
vi.mock("@/features/timetable/hooks", () => ({ useClasses: () => ({ data: [{ _id: "c1", name: "Year 7 Gold" }] }) }));

const events: CalendarEvent[] = [
  { _id: "e1", title: "Founders' Day", description: "Assembly on the field", type: "event", location: "Main Field", startDate: "2026-10-20", endDate: "2026-10-20", allDay: true, startTime: null, endTime: null, audienceRoles: [], classes: [], derived: false },
  { _id: "e2", title: "Mid-term break", description: "", type: "holiday", location: "", startDate: "2026-10-26", endDate: "2026-10-30", allDay: true, startTime: null, endTime: null, audienceRoles: [], classes: [], derived: false },
  { _id: "t1", title: "Term 1 ends (2026/2027)", description: "", type: "term", location: "", startDate: "2026-10-30", endDate: "2026-10-30", allDay: true, startTime: null, endTime: null, audienceRoles: [], classes: [], derived: true },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><main><CalendarPage /></main></MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T10:00:00"));
  vi.spyOn(calendarApi, "events").mockResolvedValue(events);
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null })) as never;
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); role = "admin"; });

describe("CalendarPage", () => {
  it("shows the current month with events, and passes axe", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "October 2026" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Event: Founders' Day" })).toBeInTheDocument();
    // multi-day holiday appears on each day it spans
    expect(screen.getAllByRole("button", { name: "Holiday: Mid-term break" })).toHaveLength(5);
    expect(await violations()).toEqual([]);
  });

  it("selecting a day lists its events, and an event opens its details", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    renderPage();
    await screen.findByRole("button", { name: "Event: Founders' Day" });
    await user.click(screen.getByRole("button", { name: /^20 October, 1 event/ }));
    const panel = screen.getByRole("heading", { name: /Tuesday, 20 October/ }).closest("div")!.parentElement!;
    await user.click(within(panel).getByRole("button", { name: /Founders' Day/ }));
    const dialog = await screen.findByRole("dialog", { name: "Founders' Day" });
    expect(dialog).toHaveTextContent("Main Field");
    expect(dialog).toHaveTextContent("Assembly on the field");
  });

  it("lets leadership add and edit events but only lets others read", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    const { unmount } = renderPage();
    expect(await screen.findByRole("button", { name: /Add event/ })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Event: Founders' Day" }));
    expect(await screen.findByRole("button", { name: /Edit/ })).toBeInTheDocument();
    unmount();

    role = "parent";
    renderPage();
    await screen.findByRole("heading", { name: "October 2026" });
    expect(screen.queryByRole("button", { name: /Add event/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Event: Founders' Day" }));
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
  });

  it("labels term markers as coming from Settings and hides edit for them", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    renderPage();
    const chip = (await screen.findAllByRole("button", { name: "Term: Term 1 ends (2026/2027)" }))[0]!;
    await user.click(chip);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("academic calendar in Settings");
    expect(within(dialog).queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
  });

  it("offers an agenda view of upcoming events", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    renderPage();
    await screen.findByRole("heading", { name: "October 2026" });
    await user.click(screen.getByRole("button", { name: "agenda" }));
    expect(await screen.findByRole("region", { name: /Tuesday, 20 October/ })).toBeInTheDocument();
  });

  it("navigates months", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    renderPage();
    await screen.findByRole("heading", { name: "October 2026" });
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(await screen.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(await screen.findByRole("heading", { name: "October 2026" })).toBeInTheDocument();
  });
});
