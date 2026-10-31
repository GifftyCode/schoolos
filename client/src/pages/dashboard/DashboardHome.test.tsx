import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardHome from "./DashboardHome";
import { violations } from "@/test/axe";
import { dashboardApi } from "@/api/dashboardApi";
import type { DashboardData } from "@/types/dashboard";
import type { User } from "@/types/auth";

const admin: User = {
  _id: "1", firstName: "Ada", lastName: "Obi", email: "ada@school.ng", role: "admin",
  isActive: true, isEmailVerified: true, createdAt: "2026-01-01",
};
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: admin }) }));

const leadership: DashboardData = {
  kind: "leadership",
  generatedAt: "2026-10-31T10:00:00Z",
  students: { active: 1284 },
  staff: { active: 96, onLeave: 3 },
  classes: { active: 40, markedToday: 31 },
  attendance: {
    today: { date: "2026-10-30", rate: 96.4, total: 1200 },
    trend: [
      { date: "2026-10-26", rate: 94.1, total: 1190 },
      { date: "2026-10-27", rate: 95.6, total: 1195 },
      { date: "2026-10-28", rate: 93.2, total: 1201 },
      { date: "2026-10-29", rate: 96.0, total: 1198 },
      { date: "2026-10-30", rate: 96.4, total: 1200 },
    ],
  },
  studentsByYearGroup: [{ label: "Year 9", count: 210 }, { label: "Year 7", count: 180 }],
  admissions: { open: 12, pipeline: [{ status: "submitted", count: 5 }, { status: "under_review", count: 7 }] },
  finance: { currency: "NGN", revenueThisTerm: 18_200_000, outstanding: 6_400_000, overdueInvoices: 14, collectionRate: 74.2 },
};

function renderHome() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><main><DashboardHome /></main></MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => vi.restoreAllMocks());

describe("DashboardHome (leadership)", () => {
  it("shows real figures, the chart summary, and passes axe", async () => {
    vi.spyOn(dashboardApi, "get").mockResolvedValue(leadership);
    renderHome();
    expect(await screen.findByText("1,284")).toBeInTheDocument();
    expect(screen.getByText("96.4%")).toBeInTheDocument();
    expect(screen.getByText(/31 of 40 registers marked/)).toBeInTheDocument();
    expect(screen.getByText("₦18.2M")).toBeInTheDocument();
    expect(screen.getByText(/14 overdue invoices/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Attendance rate, 5 days\. Latest 96\.4%/ })).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("offers the chart's numbers as a table", async () => {
    vi.spyOn(dashboardApi, "get").mockResolvedValue(leadership);
    renderHome();
    await screen.findByText("1,284");
    await userEvent.click(screen.getByRole("button", { name: "View as table" }));
    const table = screen.getByRole("table", { name: "Attendance rate" });
    expect(table).toHaveTextContent("93.2%");
    expect(table).toHaveTextContent("1,201 students marked");
  });

  it("steps through chart values with the keyboard", async () => {
    vi.spyOn(dashboardApi, "get").mockResolvedValue(leadership);
    renderHome();
    const chart = await screen.findByRole("img", { name: /Attendance rate/ });
    chart.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(await screen.findByRole("status", { name: "" })).toHaveTextContent("96.4%");
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getAllByRole("status").some((n) => n.textContent?.includes("96%"))).toBe(true);
  });

  it("shows a recoverable error", async () => {
    vi.spyOn(dashboardApi, "get").mockRejectedValue(new Error("Network down"));
    renderHome();
    expect(await screen.findByRole("alert")).toHaveTextContent("Network down");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("DashboardHome (parent)", () => {
  it("invites a parent with no children to apply", async () => {
    vi.spyOn(dashboardApi, "get").mockResolvedValue({ kind: "parent", currency: "NGN", children: [], generatedAt: "x" });
    renderHome();
    expect(await screen.findByText("No children linked yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start an application" })).toHaveAttribute("href", "/dashboard/admissions");
  });
});
