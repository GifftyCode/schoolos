import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { violations } from "@/test/axe";
import type { Scholarship } from "@/types/scholarships";

const api = vi.hoisted(() => ({ list: vi.fn(), summary: vi.fn(), award: vi.fn(), update: vi.fn(), apply: vi.fn(), suspend: vi.fn(), reinstate: vi.fn(), end: vi.fn(), forStudent: vi.fn() }));
vi.mock("@/api/scholarshipApi", () => ({ scholarshipApi: api }));
vi.mock("@/api/settingsApi", () => ({ settingsApi: { get: vi.fn().mockResolvedValue({ data: { settings: { academicYears: [{ _id: "y1", label: "2026/2027", isCurrent: true, terms: [{ _id: "t1", name: "Term 1" }, { _id: "t2", name: "Term 2" }] }] } } }) } }));
vi.mock("@/api/studentApi", () => ({ studentApi: { list: vi.fn().mockResolvedValue({ data: { items: [{ _id: "st1", studentId: "STU-1", user: { firstName: "Ada", lastName: "Okafor" } }] } }) } }));
let role = "admin";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { _id: "u1", role } }) }));

import { Scholarships } from "./Scholarships";
import { ChildScholarships } from "./ChildScholarships";

const sch = (over: Partial<Scholarship> = {}): Scholarship => ({
  _id: "s1", name: "Academic Excellence", category: "academic", kind: "percent", value: 50, covers: ["tuition"], capPerInvoice: null, status: "active", academicYearId: "y1", academicYearLabel: "2026/2027",
  termIds: [], conditions: "Keep 70%", reviewDate: null, totalApplied: 200000, invoices: 1, sponsor: "Old Boys", student: { id: "st1", name: "Ada Okafor", studentId: "STU-1", className: "Year 7" }, ...over,
});
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><main>{ui}</main></QueryClientProvider>);

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  role = "admin";
  api.summary.mockResolvedValue({ awards: 3, active: 2, totalApplied: 450000, reviewsDue: 1, byCategory: [] });
});

describe("scholarships list", () => {
  it("shows each award with what it has taken off, and passes axe", async () => {
    api.list.mockResolvedValue([sch(), sch({ _id: "s2", name: "Sports Bursary", status: "suspended", kind: "fixed", value: 30000 })]);
    wrap(<Scholarships />);
    expect(await screen.findByText(/Academic Excellence/)).toBeInTheDocument();
    expect(screen.getByText(/50% off/)).toBeInTheDocument();
    expect(screen.getAllByText(/Ada Okafor/, { selector: "p" })).toHaveLength(2);
    expect(screen.getByText("paused")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("pauses an award with a reason, and resumes a paused one", async () => {
    api.list.mockResolvedValue([sch(), sch({ _id: "s2", name: "Sports Bursary", status: "suspended" })]);
    api.suspend.mockResolvedValue(null); api.reinstate.mockResolvedValue(null);
    vi.spyOn(window, "prompt").mockReturnValue("Grades slipped");
    const user = userEvent.setup();
    wrap(<Scholarships />);
    await screen.findByText(/Academic Excellence/);
    await user.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(api.suspend).toHaveBeenCalledWith("s1", "Grades slipped"));
    await user.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(api.reinstate).toHaveBeenCalledWith("s2"));
  });

  it("awards a scholarship: find the student, name it, set a percentage, and send it", async () => {
    api.list.mockResolvedValue([]);
    api.award.mockResolvedValue({ id: "n", applied: [] });
    const user = userEvent.setup();
    wrap(<Scholarships />);
    await user.click(await screen.findByRole("button", { name: "Award a scholarship" }));
    await user.type(await screen.findByLabelText("Find the student"), "Ada");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(await screen.findByRole("button", { name: /Ada Okafor/ }));
    await user.type(screen.getByLabelText("Name of the award"), "Merit");
    await user.type(screen.getByLabelText("Percentage (1–100)"), "40");
    await user.click(screen.getByLabelText("Tuition"));
    await user.click(screen.getByLabelText("Term 2"));
    await user.click(screen.getByRole("button", { name: "Award" }));
    await waitFor(() => expect(api.award).toHaveBeenCalled());
    expect(api.award.mock.calls[0]![0]).toMatchObject({ studentId: "st1", academicYearId: "y1", name: "Merit", kind: "percent", value: 40, covers: ["tuition"], termIds: ["t2"], applyNow: true });
  });

  it("finance staff who can't award see the list but no buttons to change it", async () => {
    role = "accountant";
    api.list.mockResolvedValue([sch()]);
    wrap(<Scholarships />);
    await screen.findByText(/Academic Excellence/);
    expect(screen.queryByRole("button", { name: "Award a scholarship" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
  });
});

describe("a parent's view", () => {
  it("shows the child's scholarship and nothing at all when there is none", async () => {
    api.forStudent.mockResolvedValueOnce([sch({ sponsor: undefined })]);
    const { unmount } = wrap(<ChildScholarships studentId="st1" />);
    expect(await screen.findByText(/Academic Excellence/)).toBeInTheDocument();
    expect(screen.getByText(/Keep 70%/)).toBeInTheDocument();
    expect(screen.queryByText(/Old Boys/)).not.toBeInTheDocument();
    unmount();
    api.forStudent.mockResolvedValueOnce([]);
    const { container } = wrap(<ChildScholarships studentId="st2" />);
    await waitFor(() => expect(api.forStudent).toHaveBeenCalledTimes(2));
    expect(container.querySelector("section")).toBeNull();
  });
});
