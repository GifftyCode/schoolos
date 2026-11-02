import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { evenSplit, addMonths, generateRows, rowsProblem, rowsTotal } from "./schedule";
import { PlanBuilder } from "./PlanBuilder";
import { PayOnlineModal } from "./PayOnlineModal";
import { InvoiceDetailModal } from "@/components/dashboard/InvoiceDetailModal";
import { financeApi } from "@/api/financeApi";
import { violations } from "@/test/axe";

let role = "accountant";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Femi", lastName: "A", email: "f@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

afterEach(() => { vi.restoreAllMocks(); role = "accountant"; });

describe("schedule helpers", () => {
  it("splits evenly to the kobo and puts the remainder on the last instalment", () => {
    expect(evenSplit(450000, 3)).toEqual([150000, 150000, 150000]);
    expect(evenSplit(100000, 3)).toEqual([33333.33, 33333.33, 33333.34]);
    expect(rowsTotal(generateRows(100000, 3, "2026-12-01", 1))).toBe(100000);
  });

  it("steps by months without overflowing short months or years", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-15", 2)).toBe("2027-01-15");
    expect(generateRows(300, 3, "2026-12-31", 1).map((r) => r.dueDate)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
  });

  it("explains what's wrong with a plan in plain words", () => {
    const ok = [{ amount: "100", dueDate: "2026-12-01" }, { amount: "100", dueDate: "2027-01-01" }];
    expect(rowsProblem(ok, 200)).toBeNull();
    expect(rowsProblem(ok, 250)).toMatch(/add up to 200 but the invoice is 250/);
    expect(rowsProblem([{ amount: "", dueDate: "2026-12-01" }], 0)).toMatch(/amount/);
    expect(rowsProblem([{ amount: "5", dueDate: "" }], 5)).toMatch(/due date/);
    expect(rowsProblem([{ amount: "100", dueDate: "2027-01-01" }, { amount: "100", dueDate: "2026-12-01" }], 200)).toMatch(/after the one before/);
  });
});

describe("PlanBuilder", () => {
  it("creates an even plan, shows it adds up, and saves it", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(financeApi, "setPlan").mockResolvedValue({});
    const done = vi.fn();
    render(<main><PlanBuilder invoiceId="i1" total={450000} onSaved={done} /></main>);
    await user.clear(screen.getByLabelText("First due"));
    await user.type(screen.getByLabelText("First due"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Create an even split" }));
    expect(screen.getByLabelText("Instalment 1 amount")).toHaveValue(150000);
    expect(screen.getByLabelText("Instalment 3 due")).toHaveValue("2027-02-01");
    expect(screen.getByRole("status")).toHaveTextContent("Adds up to ₦450,000, matching the invoice.");
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("i1", [
      { amount: 150000, dueDate: "2026-12-01" }, { amount: 150000, dueDate: "2027-01-01" }, { amount: 150000, dueDate: "2027-02-01" },
    ]));
    expect(done).toHaveBeenCalled();
  });

  it("blocks saving while the instalments don't add up, and says by how much", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(financeApi, "setPlan");
    render(<main><PlanBuilder invoiceId="i1" total={450000} onSaved={() => {}} /></main>);
    await user.clear(screen.getByLabelText("First due"));
    await user.type(screen.getByLabelText("First due"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Create an even split" }));
    await user.clear(screen.getByLabelText("Instalment 1 amount"));
    await user.type(screen.getByLabelText("Instalment 1 amount"), "100000");
    expect(screen.getByRole("status")).toHaveTextContent(/add up to 400,000 but the invoice is 450,000/);
    expect(screen.getByRole("button", { name: "Save plan" })).toBeDisabled();
    expect(save).not.toHaveBeenCalled();
  });

  it("edits and removes an existing plan, with confirmation", async () => {
    const user = userEvent.setup();
    const remove = vi.spyOn(financeApi, "removePlan").mockResolvedValue({});
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<main><PlanBuilder invoiceId="i1" total={300000} existing={[{ amount: 150000, dueDate: "2026-12-01T00:00:00.000Z" }, { amount: 150000, dueDate: "2027-01-01T00:00:00.000Z" }]} onSaved={() => {}} /></main>);
    expect(screen.getByLabelText("Instalment 2 due")).toHaveValue("2027-01-01");
    expect(screen.getByRole("button", { name: "Update plan" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Remove plan" }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove plan" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("i1"));
  });

  it("shows the server's refusal and keeps the rows", async () => {
    const user = userEvent.setup();
    vi.spyOn(financeApi, "setPlan").mockRejectedValue({ response: { data: { message: "Instalment 1 is due in the past but hasn't been paid." } }, isAxiosError: true });
    render(<main><PlanBuilder invoiceId="i1" total={300000} existing={[{ amount: 150000, dueDate: "2026-12-01" }, { amount: 150000, dueDate: "2027-01-01" }]} onSaved={() => {}} /></main>);
    await user.click(screen.getByRole("button", { name: "Update plan" }));
    expect(await screen.findByText(/due in the past/)).toBeInTheDocument();
    expect(screen.getByLabelText("Instalment 1 amount")).toHaveValue(150000);
  });
});

describe("PayOnlineModal with a payment plan", () => {
  const invoice = { _id: "i1", invoiceNumber: "INV-0001", balance: 300000, dueNow: 100000 };

  it("offers to pay just what's due now", async () => {
    const user = userEvent.setup();
    const pay = vi.spyOn(financeApi, "payOnline").mockResolvedValue({ data: { authorizationUrl: "https://x.test/y" } });
    Object.defineProperty(window, "location", { value: { ...window.location, assign: vi.fn() }, writable: true });
    render(<PayOnlineModal open onClose={() => {}} invoice={invoice} />);
    await user.click(screen.getByRole("radio", { name: /Pay what's due now/ }));
    await user.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(pay).toHaveBeenCalledWith("i1", 100000));
  });

  it("doesn't offer it when nothing is due yet or it equals the whole balance", () => {
    const a = render(<PayOnlineModal open onClose={() => {}} invoice={{ ...invoice, dueNow: 0 }} />);
    expect(screen.queryByRole("radio", { name: /due now/ })).not.toBeInTheDocument();
    a.unmount();
    render(<PayOnlineModal open onClose={() => {}} invoice={{ ...invoice, dueNow: 300000 }} />);
    expect(screen.queryByRole("radio", { name: /due now/ })).not.toBeInTheDocument();
  });
});

describe("the invoice dialog", () => {
  const base = {
    _id: "i1", invoiceNumber: "INV-0001", status: "overdue", academicYearLabel: "2026/2027", termLabel: "Term 1", dueDate: "2027-02-01", items: [{ name: "Tuition", amount: 450000 }], discountAmount: 0, adjustments: [],
    totalAmount: 450000, amountPaid: 200000, balance: 250000, student: { user: { firstName: "Ada", lastName: "Eze" } },
  };
  const planned = {
    ...base, plan: { installments: [{ amount: 150000, dueDate: "2026-11-01" }, { amount: 150000, dueDate: "2026-12-01" }, { amount: 150000, dueDate: "2027-02-01" }] }, dueNow: 100000,
    schedule: [
      { label: "Instalment 1", amount: 150000, dueDate: "2026-11-01", paid: 150000, due: 0, state: "paid" },
      { label: "Instalment 2", amount: 150000, dueDate: "2026-12-01", paid: 50000, due: 100000, state: "overdue" },
      { label: "Instalment 3", amount: 150000, dueDate: "2027-02-01", paid: 0, due: 150000, state: "upcoming" },
    ],
  };

  it("shows the schedule to everyone, with each instalment's state and what's due now", async () => {
    role = "parent";
    vi.spyOn(financeApi, "getInvoice").mockResolvedValue({ data: { invoice: planned, payments: [] } } as never);
    render(<InvoiceDetailModal invoiceId="i1" canManage={false} onClose={() => {}} />);
    const list = await screen.findByRole("list", { name: "Payment plan" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Paid");
    expect(rows[1]).toHaveTextContent("Overdue");
    expect(rows[2]).toHaveTextContent("Upcoming");
    expect(screen.getByText(/Due now:/)).toHaveTextContent("100,000");
    expect(screen.queryByText(/Offer a payment plan|Change the payment plan/)).not.toBeInTheDocument();
  });

  it("finance can offer a plan on an invoice that has none, or change an existing one", async () => {
    vi.spyOn(financeApi, "getInvoice").mockResolvedValueOnce({ data: { invoice: base, payments: [] } } as never);
    const a = render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    expect(await screen.findByText("Offer a payment plan")).toBeInTheDocument();
    a.unmount();
    vi.spyOn(financeApi, "getInvoice").mockResolvedValue({ data: { invoice: planned, payments: [] } } as never);
    render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    expect(await screen.findByText("Change the payment plan")).toBeInTheDocument();
  });
});
