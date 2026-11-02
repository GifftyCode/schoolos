import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PayrollPage from "@/pages/dashboard/PayrollPage";
import PayslipsPage from "@/pages/dashboard/PayslipsPage";
import { monthLabel, lastMonth } from "./format";
import { payrollApi } from "@/api/payrollApi";
import * as download from "@/lib/download";
import { violations } from "@/test/axe";
import type { PayrollLine, PayrollRun, PayrollSettings } from "@/types/payroll";

let role = "hr_manager";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Hope", lastName: "Manager", email: "h@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const totals = { gross: 400000, deductions: 77460, net: 322540, paye: 49460, pension: 28000, employerPension: 35000, headcount: 1 };
const lineOf = (over: Partial<PayrollLine> = {}): PayrollLine => ({
  staff: "s1", name: "Ade Teacher", staffId: "STF-4", jobTitle: "Physics teacher", basic: 200000, housing: 100000, transport: 50000, allowances: [], extraEarnings: 0, gross: 400000,
  unpaidDays: 0, unpaidLeave: 0, pension: 28000, nhf: 0, paye: 49460, otherDeductions: 0, deductions: 77460, net: 322540, employerPension: 35000, adjustments: [], hasBank: true, bankLast4: "6789", ...over,
});
const run = (over: Partial<PayrollRun> = {}): PayrollRun => ({
  _id: "r1", period: "2026-10", status: "draft", workingDays: 22, totals, skipped: [], createdAt: "2026-11-01T09:00:00Z", approvedAt: null, paidAt: null, paymentReference: null, lines: [lineOf()], ...over,
});
const settings: PayrollSettings = {
  bands: [{ upTo: 800000, rate: 0 }, { upTo: 3000000, rate: 15 }, { upTo: null, rate: 25 }],
  pensionEmployeeRate: 8, pensionEmployerRate: 10, nhfRate: 2.5, rentReliefRate: 20, rentReliefCap: 500000,
};

function renderAt(url = "/dashboard/payroll") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><PayrollPage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(payrollApi, "runs").mockResolvedValue([run({ lines: undefined })]);
  vi.spyOn(payrollApi, "run").mockResolvedValue(run());
  vi.spyOn(payrollApi, "settings").mockResolvedValue({ settings, confirmed: false });
});
afterEach(() => { vi.restoreAllMocks(); role = "hr_manager"; });

describe("helpers", () => {
  it("names months and finds last month", () => {
    expect(monthLabel("2026-10")).toBe("October 2026");
    expect(lastMonth(new Date(2026, 0, 15))).toBe("2025-12");
    expect(lastMonth(new Date(2026, 10, 2))).toBe("2026-10");
  });
});

describe("payroll runs", () => {
  it("lists payrolls with status and net pay, and passes axe", async () => {
    renderAt();
    const item = await screen.findByRole("button", { name: /October 2026/ });
    expect(item).toHaveTextContent("1 people");
    expect(item).toHaveTextContent("₦322,540");
    expect(item).toHaveTextContent("Draft");
    expect(await violations()).toEqual([]);
  });

  it("starts a payroll for a month and opens it", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(payrollApi, "create").mockResolvedValue(run());
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Start a payroll/ }));
    const dialog = await screen.findByRole("dialog", { name: "Start a payroll" });
    await user.clear(within(dialog).getByLabelText("Month"));
    await user.type(within(dialog).getByLabelText("Month"), "2026-10");
    await user.click(within(dialog).getByRole("button", { name: "Start" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith("2026-10"));
    expect(await screen.findByRole("heading", { name: "October 2026" })).toBeInTheDocument();
  });

  it("shows the server's reason if it can't start", async () => {
    const user = userEvent.setup();
    vi.spyOn(payrollApi, "create").mockRejectedValue({ response: { data: { message: "Nobody has pay set up yet, so there's nothing to run." } }, isAxiosError: true });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Start a payroll/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Start" }));
    expect(await screen.findByText(/nothing to run/)).toBeInTheDocument();
  });

  it("the accountant sees payrolls but can't start one or open staff pay", async () => {
    role = "accountant";
    renderAt();
    await screen.findByRole("button", { name: /October 2026/ });
    expect(screen.queryByRole("button", { name: /Start a payroll/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Staff pay" })).not.toBeInTheDocument();
  });
});

describe("a draft payroll", () => {
  it("shows each person's pay, who's missing and who has no bank account, and passes axe", async () => {
    vi.spyOn(payrollApi, "run").mockResolvedValue(run({ skipped: [{ staff: "x", name: "Bisi Teacher", reason: "No pay set up yet" }], lines: [lineOf({ hasBank: false })] }));
    renderAt("/dashboard/payroll?run=r1");
    const row = (await screen.findByRole("rowheader", { name: /Ade Teacher/ })).closest("tr")!;
    expect(row).toHaveTextContent("₦400,000");
    expect(row).toHaveTextContent("₦322,540");
    expect(row).toHaveTextContent("no bank account");
    expect(screen.getByText(/Bisi Teacher/)).toBeInTheDocument();
    expect(screen.getByText(/no bank account on file/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("HR can recalculate and adjust, but not approve; administrators approve after confirming", async () => {
    const user = userEvent.setup();
    const recalc = vi.spyOn(payrollApi, "recalculate").mockResolvedValue(run());
    const approve = vi.spyOn(payrollApi, "approve").mockResolvedValue(run({ status: "approved" }));
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const a = renderAt("/dashboard/payroll?run=r1");
    await user.click(await screen.findByRole("button", { name: /Recalculate/ }));
    await waitFor(() => expect(recalc).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Adjust pay for Ade Teacher" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
    a.unmount();

    role = "admin";
    renderAt("/dashboard/payroll?run=r1");
    const btn = await screen.findByRole("button", { name: /Approve/ });
    await user.click(btn);
    expect(approve).not.toHaveBeenCalled(); // backed out of the confirmation
    expect((window.confirm as unknown as { mock: { calls: string[][] } }).mock.calls[0]![0]).toMatch(/lock|locked/);
    await user.click(btn);
    await waitFor(() => expect(approve).toHaveBeenCalled());
  });

  it("adds a one-off earning and a deduction for a person", async () => {
    const user = userEvent.setup();
    const adjust = vi.spyOn(payrollApi, "adjust").mockResolvedValue(run());
    renderAt("/dashboard/payroll?run=r1");
    await user.click(await screen.findByRole("button", { name: "Adjust pay for Ade Teacher" }));
    const dialog = await screen.findByRole("dialog", { name: /Adjustments for Ade Teacher/ });
    await user.click(within(dialog).getByRole("button", { name: /Add an adjustment/ }));
    await user.type(within(dialog).getByLabelText("Adjustment 1 label"), "Exam marking");
    await user.type(within(dialog).getByLabelText("Adjustment 1 amount"), "30000");
    await user.click(within(dialog).getByRole("button", { name: /Add an adjustment/ }));
    await user.type(within(dialog).getByLabelText("Adjustment 2 label"), "Salary advance");
    await user.selectOptions(within(dialog).getByLabelText("Adjustment 2 type"), "deduct");
    await user.type(within(dialog).getByLabelText("Adjustment 2 amount"), "20000");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(adjust).toHaveBeenCalledWith("r1", "s1", [{ label: "Exam marking", amount: 30000 }, { label: "Salary advance", amount: -20000 }]));
  });

  it("insists each adjustment says what it's for and has an amount", async () => {
    const user = userEvent.setup();
    const adjust = vi.spyOn(payrollApi, "adjust");
    renderAt("/dashboard/payroll?run=r1");
    await user.click(await screen.findByRole("button", { name: "Adjust pay for Ade Teacher" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Add an adjustment/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/Say what each one is for/)).toBeInTheDocument();
    expect(adjust).not.toHaveBeenCalled();
  });
});

describe("approved and paid payrolls", () => {
  it("are locked, offer payslips and the bank schedule, and the accountant marks paid", async () => {
    role = "accountant";
    const user = userEvent.setup();
    vi.spyOn(payrollApi, "run").mockResolvedValue(run({ status: "approved" }));
    const paid = vi.spyOn(payrollApi, "markPaid").mockResolvedValue(run({ status: "paid" }));
    const dl = vi.spyOn(download, "downloadFile").mockResolvedValue();
    renderAt("/dashboard/payroll?run=r1");
    expect(await screen.findByText("Approved, awaiting payment")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Adjust pay/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Recalculate/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Bank schedule/ }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/payroll/runs/r1/bank.csv", undefined, "Salary-schedule_2026-10.csv"));
    await user.click(screen.getByRole("button", { name: "Download payslip for Ade Teacher" }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/payroll/runs/r1/payslips/s1.pdf", undefined, "Payslip_STF-4_2026-10.pdf"));
    await user.click(screen.getByRole("button", { name: "Mark as paid" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark as paid" });
    await user.type(within(dialog).getByLabelText(/Bank batch reference/), "BATCH-1");
    await user.click(within(dialog).getByRole("button", { name: "Mark as paid" }));
    await waitFor(() => expect(paid).toHaveBeenCalledWith("r1", expect.objectContaining({ reference: "BATCH-1" })));
  });
});

describe("rates", () => {
  it("warns until an administrator confirms them, and HR can read but not change them", async () => {
    renderAt("/dashboard/payroll?tab=rates");
    expect(await screen.findByText("These rates haven't been confirmed yet")).toBeInTheDocument();
    expect(screen.getByLabelText("Employee pension (%)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("an administrator edits and saves, which confirms them", async () => {
    role = "admin";
    const user = userEvent.setup();
    const save = vi.spyOn(payrollApi, "saveSettings").mockResolvedValue({ settings, confirmed: true });
    renderAt("/dashboard/payroll?tab=rates");
    const pension = await screen.findByLabelText("Employee pension (%)");
    await user.clear(pension);
    await user.type(pension, "9");
    await user.click(screen.getByRole("button", { name: "Save and confirm rates" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ pensionEmployeeRate: 9, bands: [{ upTo: 800000, rate: 0 }, { upTo: 3000000, rate: 15 }, { upTo: null, rate: 25 }] })));
  });
});

describe("staff pay", () => {
  it("lists who has pay set up and who hasn't, and saves a new pay record", async () => {
    const user = userEvent.setup();
    vi.spyOn(payrollApi, "staff").mockResolvedValue([
      { id: "s1", staffId: "STF-4", name: "Ade Teacher", jobTitle: "Physics", department: "", monthly: 400000, effectiveFrom: "2026-01-01", hasBank: true, nhf: false },
      { id: "s2", staffId: "STF-5", name: "Bisi Teacher", jobTitle: "Maths", department: "", monthly: null, effectiveFrom: null, hasBank: false, nhf: false },
    ]);
    vi.spyOn(payrollApi, "staffDetail").mockResolvedValue({ name: "Bisi Teacher", staffId: "STF-5", profile: {}, history: [] });
    const save = vi.spyOn(payrollApi, "setCompensation").mockResolvedValue({ compensation: {} as never });
    renderAt("/dashboard/payroll?tab=staff");
    expect(await screen.findByText(/1 person has no pay set up/)).toBeInTheDocument();
    expect(screen.getByText("Not set")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit pay for Bisi Teacher" }));
    const dialog = await screen.findByRole("dialog", { name: "Bisi Teacher" });
    await user.type(within(dialog).getByLabelText("Basic salary"), "150000");
    await user.click(within(dialog).getByRole("button", { name: "Add an allowance" }));
    await user.type(within(dialog).getByLabelText("Allowance 1 name"), "Exam duties");
    await user.type(within(dialog).getByLabelText("Allowance 1 amount"), "10000");
    await user.click(within(dialog).getByRole("button", { name: "Save pay" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("s2", expect.objectContaining({ basic: 150000, allowances: [{ name: "Exam duties", amount: 10000 }] })));
  });

  it("won't save without a basic salary", async () => {
    const user = userEvent.setup();
    vi.spyOn(payrollApi, "staff").mockResolvedValue([{ id: "s2", staffId: "STF-5", name: "Bisi Teacher", jobTitle: "", department: "", monthly: null, effectiveFrom: null, hasBank: false, nhf: false }]);
    vi.spyOn(payrollApi, "staffDetail").mockResolvedValue({ name: "Bisi Teacher", staffId: "STF-5", profile: {}, history: [] });
    const save = vi.spyOn(payrollApi, "setCompensation");
    renderAt("/dashboard/payroll?tab=staff");
    await user.click(await screen.findByRole("button", { name: "Edit pay for Bisi Teacher" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save pay" }));
    expect(await screen.findByText("Enter the basic salary.")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
});

describe("my payslips", () => {
  const renderSlips = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}><MemoryRouter><main><PayslipsPage /></main></MemoryRouter></QueryClientProvider>);
  };

  it("lists approved months and downloads one", async () => {
    role = "teacher";
    const user = userEvent.setup();
    vi.spyOn(payrollApi, "myPayslips").mockResolvedValue([{ period: "2026-10", status: "paid", paidAt: "2026-10-28", gross: 400000, deductions: 77460, net: 322540 }]);
    const dl = vi.spyOn(download, "downloadFile").mockResolvedValue();
    renderSlips();
    const row = (await screen.findByText("October 2026")).closest("li")!;
    expect(row).toHaveTextContent("₦322,540");
    expect(row).toHaveTextContent("Paid");
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Download October 2026 payslip" }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/payroll/me/payslips/2026-10.pdf", undefined, "Payslip_2026-10.pdf"));
  });

  it("has a friendly empty state", async () => {
    role = "teacher";
    vi.spyOn(payrollApi, "myPayslips").mockResolvedValue([]);
    renderSlips();
    expect(await screen.findByText("No payslips yet")).toBeInTheDocument();
  });
});
