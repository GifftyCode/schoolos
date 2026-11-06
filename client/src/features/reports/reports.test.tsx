import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReportsPage from "@/pages/dashboard/ReportsPage";
import { reportsApi } from "@/api/reportsApi";
import { violations } from "@/test/axe";
import type { ReportInfo } from "@/types/reports";

const reports: ReportInfo[] = [
  { id: "students", title: "Student register", description: "Every student.", filters: [{ key: "status", label: "Status", type: "select", default: "active", options: [["active", "Current students"], ["", "Everyone"]] }, { key: "yearGroup", label: "Year group", type: "text" }] },
  { id: "payments", title: "Payments received", description: "Payments in a date range.", filters: [{ key: "from", label: "From", type: "date" }, { key: "to", label: "To", type: "date" }] },
];
const renderPage = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><main><ReportsPage /></main></QueryClientProvider>);
beforeEach(() => vi.restoreAllMocks());

describe("Reports", () => {
  it("shows a card per report and downloads with the chosen filters", async () => {
    const user = userEvent.setup();
    vi.spyOn(reportsApi, "list").mockResolvedValue(reports);
    const dl = vi.spyOn(reportsApi, "download").mockResolvedValue();
    renderPage();
    const card = (await screen.findByRole("heading", { name: "Student register" })).closest("div[class*='flex-col']")!.parentElement!.parentElement as HTMLElement;
    await user.selectOptions(within(card).getByLabelText("Status"), "");
    await user.type(within(card).getByLabelText("Year group"), "Year 7");
    await user.click(within(card).getByRole("button", { name: /Download spreadsheet: Student register/ }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("students", { status: "", yearGroup: "Year 7" }));
    expect(await violations()).toEqual([]);
  });

  it("starts each report on its sensible default", async () => {
    const user = userEvent.setup();
    vi.spyOn(reportsApi, "list").mockResolvedValue(reports);
    const dl = vi.spyOn(reportsApi, "download").mockResolvedValue();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Download spreadsheet: Student register/ }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("students", { status: "active", yearGroup: "" }));
  });

  it("explains an empty list and a failure", async () => {
    vi.spyOn(reportsApi, "list").mockResolvedValueOnce([]);
    const { unmount } = renderPage();
    expect(await screen.findByText("No reports for your role")).toBeInTheDocument();
    unmount();
    vi.spyOn(reportsApi, "list").mockRejectedValueOnce(new Error("boom"));
    renderPage();
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });
});
