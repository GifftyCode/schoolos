import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LeavePage from "@/pages/dashboard/LeavePage";
import { weekdaysBetween } from "./RequestModal";
import { leaveApi } from "@/api/leaveApi";
import { violations } from "@/test/axe";
import type { LeaveBalance, LeaveRequestItem, LeaveType } from "@/types/leave";

let role = "teacher";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ade", lastName: "Teacher", email: "a@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const types: LeaveType[] = [
  { id: "annual", label: "Annual leave", paid: true, entitlement: 20, backdateDays: 0 },
  { id: "sick", label: "Sick leave", paid: true, entitlement: 12, backdateDays: 14 },
  { id: "unpaid", label: "Unpaid leave", paid: false, entitlement: null, backdateDays: 0 },
];
const balances: Record<string, LeaveBalance> = {
  annual: { label: "Annual leave", paid: true, entitlement: 20, used: 5, pending: 3, remaining: 12 },
  sick: { label: "Sick leave", paid: true, entitlement: 12, used: 0, pending: 0, remaining: 12 },
  unpaid: { label: "Unpaid leave", paid: false, entitlement: null, used: 0, pending: 0, remaining: null },
};
const req = (over: Partial<LeaveRequestItem> = {}): LeaveRequestItem => ({
  _id: "r1", type: "annual", typeLabel: "Annual leave", startDate: "2026-12-07", endDate: "2026-12-11", workingDays: 5, reason: "Family wedding", status: "pending",
  decisionNote: "", decidedAt: null, decidedBy: null, createdAt: "2026-11-02T09:00:00Z", mine: true, ...over,
});
const theirs = (over: Partial<LeaveRequestItem> = {}) => req({ mine: false, staff: { id: "s2", name: "Bisi Maths", jobTitle: "Maths teacher", staffId: "STF-2" }, ...over });
const page = (p: { items: LeaveRequestItem[] }) => ({ ...p, total: p.items.length, page: 1 });

function renderAt(url = "/dashboard/leave") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><LeavePage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(leaveApi, "types").mockResolvedValue(types);
  vi.spyOn(leaveApi, "balance").mockResolvedValue({ year: "2026", balances });
  vi.spyOn(leaveApi, "list").mockImplementation(async (p) => page({ items: p.scope === "mine" ? [req()] : [theirs()] }));
});
afterEach(() => { vi.restoreAllMocks(); role = "teacher"; });

describe("weekdaysBetween", () => {
  it("counts Monday to Friday only", () => {
    expect(weekdaysBetween("2026-12-07", "2026-12-11")).toBe(5);
    expect(weekdaysBetween("2026-12-07", "2026-12-13")).toBe(5); // through the weekend
    expect(weekdaysBetween("2026-12-12", "2026-12-13")).toBe(0);
    expect(weekdaysBetween("2026-12-11", "2026-12-07")).toBe(0);
    expect(weekdaysBetween("", "2026-12-07")).toBe(0);
  });
});

describe("My leave", () => {
  it("shows what's left per kind of leave, with pending days, and your requests", async () => {
    renderAt();
    const balancesSection = await screen.findByRole("region", { name: /Your leave in/ });
    const annual = (await within(balancesSection).findByText("Annual leave")).closest("li")!;
    expect(annual).toHaveTextContent("12 days left");
    expect(annual).toHaveTextContent("5 approved · 3 awaiting approval · of 20");
    expect(within(balancesSection).queryByText("Unpaid leave")).not.toBeInTheDocument(); // no limit and unused: nothing to show
    const item = await screen.findByText("Family wedding", { exact: false });
    expect(item.closest("li")).toHaveTextContent("Awaiting decision");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument(); // a teacher has no approval tabs
    expect(await violations()).toEqual([]);
  });

  it("requests leave and shows the estimated working days and a warning past the balance", async () => {
    const user = userEvent.setup();
    const send = vi.spyOn(leaveApi, "request").mockResolvedValue({ request: req() });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Request leave/ }));
    const dialog = await screen.findByRole("dialog", { name: "Request leave" });
    expect(within(dialog).getByRole("option", { name: "Annual leave · 12 days left" })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/First day/), "2026-12-07");
    await user.clear(within(dialog).getByLabelText(/Last day/));
    await user.type(within(dialog).getByLabelText(/Last day/), "2026-12-25");
    expect(within(dialog).getByRole("status")).toHaveTextContent("About 15 working days");
    expect(within(dialog).getByRole("status")).toHaveTextContent("more than the 12 days you have left");
    await user.clear(within(dialog).getByLabelText(/Last day/));
    await user.type(within(dialog).getByLabelText(/Last day/), "2026-12-11");
    await user.type(within(dialog).getByLabelText(/Reason/), "Family wedding");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "annual", startDate: "2026-12-07", endDate: "2026-12-11", reason: "Family wedding" }));
  });

  it("asks for dates before sending, and shows the server's refusal", async () => {
    const user = userEvent.setup();
    const send = vi.spyOn(leaveApi, "request").mockRejectedValue({ response: { data: { message: "You already have approved leave that overlaps these dates." } }, isAxiosError: true });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Request leave/ }));
    const dialog = await screen.findByRole("dialog", { name: "Request leave" });
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    expect(await within(dialog).findAllByText("Choose a date")).toHaveLength(2);
    expect(send).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/First day/), "2026-12-07");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    expect(await within(dialog).findByText(/already have approved leave/)).toBeInTheDocument();
  });

  it("withdraws a pending request after confirming", async () => {
    const user = userEvent.setup();
    const cancel = vi.spyOn(leaveApi, "cancel").mockResolvedValue({ request: req({ status: "cancelled" }) });
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAt();
    const btn = await screen.findByRole("button", { name: /Cancel Annual leave/ });
    await user.click(btn);
    expect(cancel).not.toHaveBeenCalled();
    await user.click(btn);
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("r1"));
  });

  it("explains if there's no staff profile yet", async () => {
    vi.spyOn(leaveApi, "balance").mockRejectedValue({ response: { data: { message: "You don't have a staff profile yet. Ask HR to set one up before requesting leave." } }, isAxiosError: true });
    renderAt();
    expect(await screen.findByText(/don't have a staff profile/)).toBeInTheDocument();
  });
});

describe("approvals", () => {
  beforeEach(() => { role = "hr_manager"; });

  it("HR sees the extra tabs, and a notification link opens Approvals", async () => {
    renderAt("/dashboard/leave?tab=approvals");
    expect(await screen.findByRole("tab", { name: "Approvals" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Who's away" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Policy" })).toBeInTheDocument();
    expect(await screen.findByText("Bisi Maths")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("principals approve but don't edit the policy", async () => {
    role = "principal";
    renderAt();
    expect(await screen.findByRole("tab", { name: "Approvals" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Policy" })).not.toBeInTheDocument();
  });

  it("approves in one click", async () => {
    const user = userEvent.setup();
    const decide = vi.spyOn(leaveApi, "decide").mockResolvedValue({ request: theirs({ status: "approved" }) });
    renderAt("/dashboard/leave?tab=approvals");
    await user.click(await screen.findByRole("button", { name: "Approve Bisi Maths's Annual leave" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "approve", note: undefined }));
  });

  it("declining needs a reason", async () => {
    const user = userEvent.setup();
    const decide = vi.spyOn(leaveApi, "decide").mockResolvedValue({ request: theirs({ status: "rejected" }) });
    renderAt("/dashboard/leave?tab=approvals");
    await user.click(await screen.findByRole("button", { name: "Decline Bisi Maths's Annual leave" }));
    await user.click(screen.getByRole("button", { name: "Decline request" }));
    expect(await screen.findByText(/Tell them why/)).toBeInTheDocument();
    expect(decide).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Reason for declining"), "Exams that week");
    await user.click(screen.getByRole("button", { name: "Decline request" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "reject", note: "Exams that week" }));
  });

  it("your own request isn't yours to decide", async () => {
    vi.spyOn(leaveApi, "list").mockImplementation(async (p) => page({ items: p.scope === "all" ? [theirs({ mine: true })] : [] }));
    renderAt("/dashboard/leave?tab=approvals");
    expect(await screen.findByText(/Someone else needs to decide it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("filters by status and revokes approved leave with confirmation", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(leaveApi, "list").mockImplementation(async (p) => page({ items: p.status === "approved" ? [theirs({ status: "approved" })] : [] }));
    const cancel = vi.spyOn(leaveApi, "cancel").mockResolvedValue({ request: theirs({ status: "cancelled" }) });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/dashboard/leave?tab=approvals");
    await user.selectOptions(await screen.findByLabelText("Show"), "approved");
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "all", status: "approved" })));
    await user.click(await screen.findByRole("button", { name: "Cancel this leave" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("r1", "Cancelled by HR"));
  });
});

describe("who's away and the policy", () => {
  beforeEach(() => { role = "hr_manager"; });

  it("lists who is off on a day, or says everyone is in", async () => {
    const user = userEvent.setup();
    const away = vi.spyOn(leaveApi, "away").mockResolvedValueOnce({ date: "2026-12-08", away: [theirs({ status: "approved" })] }).mockResolvedValue({ date: "x", away: [] });
    renderAt("/dashboard/leave?tab=away");
    const list = await screen.findByRole("list", { name: "Staff away" });
    expect(within(list).getByText("Bisi Maths")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Day"));
    await user.type(screen.getByLabelText("Day"), "2026-12-20");
    expect(await screen.findByText("Everyone is in")).toBeInTheDocument();
    expect(away).toHaveBeenLastCalledWith("2026-12-20");
  });

  it("edits the entitlements, including removing a limit", async () => {
    const user = userEvent.setup();
    vi.spyOn(leaveApi, "policy").mockResolvedValue({ annual: 20, sick: 12, unpaid: null });
    const save = vi.spyOn(leaveApi, "savePolicy").mockResolvedValue({ annual: 25, sick: null, unpaid: null });
    renderAt("/dashboard/leave?tab=policy");
    const annual = await screen.findByLabelText("Annual leave days per year");
    expect(annual).toHaveValue(20);
    expect(screen.getByLabelText("Unpaid leave days per year")).toBeDisabled();
    await user.clear(annual);
    await user.type(annual, "25");
    const sickRow = screen.getByLabelText("Sick leave days per year").closest("li")!;
    await user.click(within(sickRow).getByRole("checkbox", { name: "No limit" }));
    await user.click(screen.getByRole("button", { name: "Save policy" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ annual: 25, sick: null, unpaid: null }));
    expect(await violations()).toEqual([]);
  });
});
