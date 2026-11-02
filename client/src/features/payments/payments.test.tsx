import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PayOnlineModal } from "./PayOnlineModal";
import PaymentCompletePage from "@/pages/dashboard/PaymentCompletePage";
import OnlinePaymentsPage from "@/pages/dashboard/OnlinePaymentsPage";
import ParentFeesView from "@/pages/dashboard/ParentFeesView";
import { financeApi } from "@/api/financeApi";
import { studentApi } from "@/api/studentApi";
import { violations } from "@/test/axe";
import * as download from "@/lib/download";
import { ReceiptModal } from "@/components/dashboard/ReceiptModal";

let role = "accountant";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Femi", lastName: "Adebayo", email: "f@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const invoice = { _id: "i1", invoiceNumber: "INV-0001", balance: 250000 };
const qc = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const wrap = (ui: React.ReactElement, url = "/") => render(<QueryClientProvider client={qc()}><MemoryRouter initialEntries={[url]}><main>{ui}</main></MemoryRouter></QueryClientProvider>);
const paid = (over = {}) => ({ data: { payment: { status: "paid", amount: 200000, currency: "NGN", receiptNumber: "RCT-0007", invoice: { number: "INV-0001" }, review: null, ...over } } });

let assign: ReturnType<typeof vi.fn>;
beforeEach(() => {
  assign = vi.fn();
  Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); role = "accountant"; });

describe("PayOnlineModal", () => {
  it("pays the full balance by sending the parent to Paystack, and passes axe", async () => {
    const user = userEvent.setup();
    const pay = vi.spyOn(financeApi, "payOnline").mockResolvedValue({ data: { authorizationUrl: "https://checkout.paystack.com/abc", reference: "r", amount: 250000 } });
    render(<PayOnlineModal open onClose={() => {}} invoice={invoice} />);
    const dialog = screen.getByRole("dialog", { name: "Pay INV-0001" });
    expect(dialog).toHaveTextContent("₦250,000");
    expect(await violations()).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: /Continue to secure payment/ }));
    await waitFor(() => expect(pay).toHaveBeenCalledWith("i1", undefined));
    expect(assign).toHaveBeenCalledWith("https://checkout.paystack.com/abc");
  });

  it("validates a part payment against the minimum and the balance before calling anything", async () => {
    const user = userEvent.setup();
    const pay = vi.spyOn(financeApi, "payOnline");
    render(<PayOnlineModal open onClose={() => {}} invoice={invoice} />);
    await user.click(screen.getByRole("radio", { name: /Pay part now/ }));
    const go = screen.getByRole("button", { name: /Continue/ });
    await user.click(go);
    expect(await screen.findByText("Enter how much you want to pay")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Amount"), "50");
    await user.click(go);
    expect(await screen.findByText(/smallest online payment is ₦100/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Amount"));
    await user.type(screen.getByLabelText("Amount"), "300000");
    await user.click(go);
    expect(await screen.findByText(/more than the balance/)).toBeInTheDocument();
    expect(pay).not.toHaveBeenCalled();
  });

  it("sends the chosen part amount", async () => {
    const user = userEvent.setup();
    const pay = vi.spyOn(financeApi, "payOnline").mockResolvedValue({ data: { authorizationUrl: "https://x.test/y" } });
    render(<PayOnlineModal open onClose={() => {}} invoice={invoice} />);
    await user.click(screen.getByRole("radio", { name: /Pay part now/ }));
    await user.type(screen.getByLabelText("Amount"), "100000");
    await user.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(pay).toHaveBeenCalledWith("i1", 100000));
  });

  it("shows the server's reason and stays put if starting fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(financeApi, "payOnline").mockRejectedValue({ response: { data: { message: "We couldn't reach the payment provider." } }, isAxiosError: true });
    render(<PayOnlineModal open onClose={() => {}} invoice={invoice} />);
    await user.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByText(/couldn't reach the payment provider/)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Continue/ })).toBeEnabled();
  });

  it("doesn't offer part payment when the balance is below the minimum", () => {
    render(<PayOnlineModal open onClose={() => {}} invoice={{ ...invoice, balance: 60 }} />);
    expect(screen.queryByRole("radio", { name: /Pay part now/ })).not.toBeInTheDocument();
  });
});

describe("the parent's fees list", () => {
  const children = { data: { students: [{ _id: "s1", user: { firstName: "Ada", lastName: "Eze" } }] } };
  const rows = { data: { items: [
    { _id: "i1", invoiceNumber: "INV-0001", academicYearLabel: "2026/2027", termLabel: "Term 1", totalAmount: 450000, balance: 250000, dueDate: "2026-12-01", status: "partially_paid" },
    { _id: "i2", invoiceNumber: "INV-0002", academicYearLabel: "2026/2027", termLabel: "Term 1", totalAmount: 50000, balance: 0, dueDate: "2026-12-01", status: "paid" },
  ] } };

  it("offers Pay online only on invoices with a balance, and only when the school has it switched on", async () => {
    vi.spyOn(studentApi, "myChildren").mockResolvedValue(children as never);
    vi.spyOn(financeApi, "listInvoices").mockResolvedValue(rows as never);
    vi.spyOn(financeApi, "paymentOptions").mockResolvedValue({ data: { online: true, minimum: 100 } });
    wrap(<ParentFeesView />);
    expect(await screen.findByRole("button", { name: "Pay invoice INV-0001 online" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay invoice INV-0002 online" })).not.toBeInTheDocument();
  });

  it("shows no pay buttons when online payment is off", async () => {
    vi.spyOn(studentApi, "myChildren").mockResolvedValue(children as never);
    vi.spyOn(financeApi, "listInvoices").mockResolvedValue(rows as never);
    vi.spyOn(financeApi, "paymentOptions").mockResolvedValue({ data: { online: false, minimum: 100 } });
    wrap(<ParentFeesView />);
    await screen.findByText("INV-0001");
    expect(screen.queryByRole("button", { name: /Pay invoice/ })).not.toBeInTheDocument();
  });
});

describe("PaymentCompletePage", () => {
  it("confirms the payment with the server using the reference Paystack sends back", async () => {
    role = "parent";
    const verify = vi.spyOn(financeApi, "verifyOnline").mockResolvedValue(paid());
    wrap(<PaymentCompletePage />, "/dashboard/fees/payment-complete?trxref=IH-1&reference=IH-1");
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(verify).toHaveBeenCalledWith("IH-1");
    expect(screen.getByText(/₦200,000/)).toBeInTheDocument();
    expect(screen.getByText("RCT-0007")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Fees" })).toHaveAttribute("href", "/dashboard/fees");
    expect(await violations()).toEqual([]);
  });

  it("keeps checking while the bank is still confirming, then shows the result", async () => {
    role = "parent";
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const verify = vi.spyOn(financeApi, "verifyOnline")
      .mockResolvedValueOnce(paid({ status: "pending", receiptNumber: null }))
      .mockResolvedValue(paid());
    wrap(<PaymentCompletePage />, "/dashboard/fees/payment-complete?reference=IH-1");
    expect(await screen.findByText(/Waiting for your bank/)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(3100);
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("explains a failed payment, a flagged one, and a missing reference", async () => {
    role = "parent";
    vi.spyOn(financeApi, "verifyOnline").mockResolvedValueOnce(paid({ status: "failed", receiptNumber: null }));
    const a = wrap(<PaymentCompletePage />, "/x?reference=IH-1");
    expect(await screen.findByText(/didn't go through/)).toBeInTheDocument();
    expect(screen.getByText(/haven't been charged/)).toBeInTheDocument();
    a.unmount();

    vi.spyOn(financeApi, "verifyOnline").mockResolvedValueOnce(paid({ status: "review", receiptNumber: null }));
    const b = wrap(<PaymentCompletePage />, "/x?reference=IH-9");
    expect(await screen.findByText(/checking your payment/)).toBeInTheDocument();
    expect(screen.getByText("IH-9")).toBeInTheDocument();
    b.unmount();

    wrap(<PaymentCompletePage />, "/x");
    expect(await screen.findByText(/couldn't find a payment to check/)).toBeInTheDocument();
  });

  it("shows an error if the server can't be asked", async () => {
    role = "parent";
    vi.spyOn(financeApi, "verifyOnline").mockRejectedValue({ response: { data: { message: "Payment not found" } }, isAxiosError: true });
    wrap(<PaymentCompletePage />, "/x?reference=IH-1");
    expect(await screen.findByText("Payment not found")).toBeInTheDocument();
  });
});

describe("OnlinePaymentsPage (finance)", () => {
  const flagged = { _id: "o1", reference: "IH-INV-0001-abc", status: "review", amount: 200000, currency: "NGN", channel: null, review: "amount_mismatch", reviewNote: "We expected NGN 200000.00 but Paystack reports NGN 1.00.", resolvedAt: null, createdAt: "2026-11-02T09:00:00Z", invoice: { number: "INV-0001" }, student: { name: "Ada Eze" }, payer: "Ngozi Eze" };
  const list = (items: unknown[], attention = items.length) => vi.spyOn(financeApi, "listOnline").mockResolvedValue({ data: { items, attention, totalPages: 1 } });

  it("opens on what needs attention and lets the accountant resolve it", async () => {
    const user = userEvent.setup();
    const spy = list([flagged]);
    const resolve = vi.spyOn(financeApi, "resolveOnline").mockResolvedValue({});
    wrap(<OnlinePaymentsPage />);
    expect(await screen.findByText("Ada Eze")).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ attention: "true" }));
    expect(screen.getByText(/Paystack reports NGN 1.00/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Mark resolved" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("o1"));
  });

  it("filters by status and has a calm empty state", async () => {
    const user = userEvent.setup();
    const spy = list([], 0);
    wrap(<OnlinePaymentsPage />);
    expect(await screen.findByText("Nothing needs attention.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Paid" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ status: "paid" })));
  });

  it("principals can read but not resolve", async () => {
    role = "principal";
    list([flagged]);
    wrap(<OnlinePaymentsPage />);
    await screen.findByText("Ada Eze");
    expect(screen.queryByRole("button", { name: "Mark resolved" })).not.toBeInTheDocument();
  });
});

describe("PDF downloads", () => {
  const receipt = { data: { payment: { receiptNumber: "RCT-0001", paidAt: "2026-11-02", amount: 200000, method: "paystack", reference: "REF", student: { studentId: "STU-1", user: { firstName: "Ada", lastName: "Eze" } }, invoice: { invoiceNumber: "INV-0001" }, recordedBy: null }, school: { name: "Ivory Hall", address: "Lagos", currency: "NGN" } } };

  it("downloads the receipt as a PDF from the receipt dialog", async () => {
    const user = userEvent.setup();
    vi.spyOn(financeApi, "getReceipt").mockResolvedValue(receipt as never);
    const dl = vi.spyOn(download, "downloadFile").mockResolvedValue();
    render(<ReceiptModal paymentId="p1" onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/finance/payments/p1/receipt.pdf", undefined, "Receipt_RCT-0001.pdf"));
  });

  it("stays usable if the download fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(financeApi, "getReceipt").mockResolvedValue(receipt as never);
    vi.spyOn(download, "downloadFile").mockRejectedValue(new Error("boom"));
    render(<ReceiptModal paymentId="p1" onClose={() => {}} />);
    const btn = await screen.findByRole("button", { name: "Download PDF" });
    await user.click(btn);
    await waitFor(() => expect(btn).toBeEnabled());
  });

  it("parents can download a statement for the child they're looking at", async () => {
    const user = userEvent.setup();
    vi.spyOn(studentApi, "myChildren").mockResolvedValue({ data: { students: [{ _id: "s1", user: { firstName: "Ada", lastName: "Eze" } }] } } as never);
    vi.spyOn(financeApi, "listInvoices").mockResolvedValue({ data: { items: [] } } as never);
    vi.spyOn(financeApi, "paymentOptions").mockResolvedValue({ data: { online: false, minimum: 100 } });
    const dl = vi.spyOn(download, "downloadFile").mockResolvedValue();
    wrap(<ParentFeesView />);
    await user.click(await screen.findByRole("button", { name: "Download statement (PDF)" }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/finance/statement/s1.pdf", undefined, "Fee-statement.pdf"));
  });
});
