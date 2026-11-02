import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InsightsPage from "@/pages/dashboard/InsightsPage";
import { analyticsApi } from "@/api/analyticsApi";
import { niceCeil } from "@/components/charts/ColumnChart";
import { violations } from "@/test/axe";
import type { Analytics } from "@/types/analytics";
import { MemoryRouter } from "react-router-dom";

const full: Analytics = {
  generatedAt: "2026-11-03T09:00:00Z", range: 30, term: { id: "t1", name: "Term 1" },
  enrolment: { active: 412, boarders: 120, joinedLast90Days: 30, boardingShare: 29.1, byYearGroup: [{ label: "Year 7", count: 60 }, { label: "Year 8", count: 55 }], gender: { female: 200, male: 212 }, admissions: [{ status: "submitted", count: 4 }, { status: "accepted", count: 2 }], boarding: { beds: 150, occupied: 120, occupancy: 80 } },
  attendance: { days: 30, rate: 94.2, lateRate: 3.1, marks: 9000, trend: [{ date: "2026-11-02", rate: 93, total: 400 }, { date: "2026-11-03", rate: 95, total: 405 }], lowestClasses: [{ label: "Year 9 Blue", count: 88.5 }] },
  results: { term: "Term 1", average: 68.4, passRate: 81.2, assessed: 3000, subjects: [{ label: "English", count: 74 }, { label: "Mathematics", count: 62 }] },
  staff: { active: 40, onLeave: 2 },
  fees: { currency: "NGN", term: "Term 1", billed: 200_000_000, collected: 150_000_000, outstanding: 50_000_000, collectionRate: 75, overdue: { count: 12, amount: 8_000_000 }, monthly: [{ date: "2026-09-01", total: 90_000_000 }, { date: "2026-10-01", total: 60_000_000 }], owedByYearGroup: [{ label: "Year 9", count: 12_000_000 }] },
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><main><InsightsPage /></main></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => vi.restoreAllMocks());

describe("Insights", () => {
  it("shows students, attendance, results and fees, and passes accessibility checks", async () => {
    vi.spyOn(analyticsApi, "get").mockResolvedValue(full);
    renderPage();
    expect(await screen.findByRole("heading", { name: "Students" })).toBeInTheDocument();
    for (const h of ["Attendance", "Results", "Fees"]) expect(screen.getByRole("heading", { name: h })).toBeInTheDocument();
    expect(screen.getByText("412")).toBeInTheDocument();
    expect(screen.getByText("94.2%")).toBeInTheDocument();
    expect(screen.getByLabelText("Average score by subject")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Fees collected against outstanding: Collected .*Outstanding/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sep\w*: .*90,000,000/ })).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("changes the attendance period", async () => {
    const user = userEvent.setup();
    const get = vi.spyOn(analyticsApi, "get").mockResolvedValue(full);
    renderPage();
    await user.click(await screen.findByRole("button", { name: "90 days" }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith(90));
    expect(screen.getByRole("button", { name: "90 days" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows only the money to the accountant", async () => {
    vi.spyOn(analyticsApi, "get").mockResolvedValue({ generatedAt: full.generatedAt, range: 30, term: full.term, fees: full.fees });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Fees" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Students" })).toBeNull();
    expect(screen.queryByRole("group", { name: /Attendance period/ })).toBeNull();
  });

  it("copes with a school that has no data yet", async () => {
    vi.spyOn(analyticsApi, "get").mockResolvedValue({ ...full, enrolment: { ...full.enrolment!, active: 0, byYearGroup: [], admissions: [] }, attendance: { days: 30, rate: null, lateRate: null, marks: 0, trend: [], lowestClasses: [] }, results: { term: null, average: null, passRate: null, assessed: 0, subjects: [] }, fees: { ...full.fees!, billed: 0, collected: 0, outstanding: 0, collectionRate: null, monthly: [], owedByYearGroup: [] } });
    renderPage();
    expect(await screen.findByText("No students enrolled yet.")).toBeInTheDocument();
    expect(screen.getByText("Nothing billed yet.")).toBeInTheDocument();
    expect(screen.getByText("No payments in the last six months.")).toBeInTheDocument();
  });

  it("tells the user when it can't load", async () => {
    vi.spyOn(analyticsApi, "get").mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("We couldn't load the insights")).toBeInTheDocument();
  });
});

describe("niceCeil", () => {
  it("rounds an axis top up to a tidy number", () => {
    expect([niceCeil(0.9), niceCeil(1.2), niceCeil(2.3), niceCeil(4.1), niceCeil(7), niceCeil(90_000_000)]).toEqual([1, 2, 2.5, 5, 10, 100_000_000]);
  });
});
