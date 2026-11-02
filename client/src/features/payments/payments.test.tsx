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
import { InvoiceDetailModal } from "@/components/dashboard/InvoiceDetailModal";
import { RefundModal } from "./RefundModal";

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

describe("discounts and refunds on an invoice", () => {
  const detail = {
    data: {
      invoice: { _id: "i1", invoiceNumber: "INV-0001", status: "partially_paid", academicYearLabel: "2026/2027", termLabel: "Term 1", dueDate: "2026-12-01", items: [{ name: "Tuition", amount: 500000 }], discountAmount: 25000, discountReason: "Sibling",
        adjustments: [{ kind: "scholarship", amount: 25000, reason: "Merit award", by: { firstName: "Head", lastName: "Teacher" }, at: "2026-11-01" }],
        totalAmount: 475000, amountPaid: 300000, balance: 175000, student: { user: { firstName: "Ada", lastName: "Eze" } } },
      payments: [
        { _id: "p1", receiptNumber: "RCT-0001", amount: 100000, refundedAmount: 0, method: "cash", paidAt: "2026-11-01" },
        { _id: "p2", receiptNumber: "RCT-0002", amount: 200000, refundedAmount: 50000, method: "paystack", paidAt: "2026-11-02" },
        { _id: "p3", receiptNumber: "RCT-0003", amount: 1000, refundedAmount: 1000, method: "cash", paidAt: "2026-11-02" },
      ],
    },
  };
  beforeEach(() => { vi.spyOn(financeApi, "getInvoice").mockResolvedValue(detail as never); });

  it("administrators see the adjustment history, refund buttons only where money is refundable, and the discount form", async () => {
    role = "admin";
    render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    expect(await screen.findByText(/Merit award/)).toBeInTheDocument();
    expect(screen.getByText(/Approved by Head Teacher/)).toBeInTheDocument();
    expect(screen.getByText("50,000 refunded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refund payment RCT-0001" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refund payment RCT-0002" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refund payment RCT-0003" })).not.toBeInTheDocument(); // fully refunded
    expect(screen.getByRole("button", { name: "Apply discount" })).toBeInTheDocument();
  });

  it("accountants can record payments but not discount or refund", async () => {
    role = "accountant";
    render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    await screen.findByText(/Merit award/);
    expect(screen.queryByRole("button", { name: /Refund payment/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply discount" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record payment" })).toBeInTheDocument();
  });

  it("applies a discount with a reason and reloads the invoice", async () => {
    role = "admin";
    const user = userEvent.setup();
    const apply = vi.spyOn(financeApi, "applyDiscount").mockResolvedValue({});
    render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    await user.type(await screen.findByLabelText(/Amount to take off/), "10000");
    await user.type(screen.getByLabelText(/^Reason/), "Early payment");
    await user.click(screen.getByRole("button", { name: "Apply discount" }));
    await waitFor(() => expect(apply).toHaveBeenCalledWith("i1", { amount: 10000, reason: "Early payment" }));
    await waitFor(() => expect(financeApi.getInvoice).toHaveBeenCalledTimes(2));
  });

  it("refunds an online payment through Paystack from the invoice", async () => {
    role = "admin";
    const user = userEvent.setup();
    const refund = vi.spyOn(financeApi, "refundPayment").mockResolvedValue({});
    render(<InvoiceDetailModal invoiceId="i1" canManage onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: "Refund payment RCT-0002" }));
    const dialog = await screen.findByRole("dialog", { name: "Refund" });
    expect(within(dialog).getByLabelText(/Amount to refund/)).toHaveValue(150000); // 200,000 less the 50,000 already refunded
    await user.type(within(dialog).getByLabelText(/^Reason/), "Charged twice");
    await user.click(within(dialog).getByRole("button", { name: "Refund through Paystack" }));
    await waitFor(() => expect(refund).toHaveBeenCalledWith("p2", { amount: 150000, reason: "Charged twice", method: "paystack" }));
  });
});

describe("RefundModal", () => {
  const cash = { kind: "payment" as const, id: "p1", label: "RCT-0001", refundable: 100000, online: false };

  it("a cash payment is refunded by recording it, never offering Paystack", async () => {
    const user = userEvent.setup();
    const refund = vi.spyOn(financeApi, "refundPayment").mockResolvedValue({});
    const done = vi.fn();
    render(<RefundModal open onClose={() => {}} onDone={done} target={cash} />);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Reason/), "Overpaid");
    await user.click(screen.getByRole("button", { name: "Record refund" }));
    await waitFor(() => expect(refund).toHaveBeenCalledWith("p1", { amount: 100000, reason: "Overpaid", method: "manual" }));
    expect(done).toHaveBeenCalled();
  });

  it("checks the amount and reason before sending, and shows the server's refusal", async () => {
    const user = userEvent.setup();
    const refund = vi.spyOn(financeApi, "refundPayment").mockRejectedValue({ response: { data: { message: "You can refund at most 0.00 of this payment" } }, isAxiosError: true });
    render(<RefundModal open onClose={() => {}} onDone={() => {}} target={cash} />);
    await user.click(screen.getByRole("button", { name: "Record refund" }));
    expect(await screen.findByText("Say why, so there's a record")).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Amount to refund/));
    await user.type(screen.getByLabelText(/Amount to refund/), "999999");
    await user.type(screen.getByLabelText(/^Reason/), "Because");
    await user.click(screen.getByRole("button", { name: "Record refund" }));
    expect(await screen.findByText(/Enter an amount between 0 and ₦100,000/)).toBeInTheDocument();
    expect(refund).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText(/Amount to refund/));
    await user.type(screen.getByLabelText(/Amount to refund/), "10");
    await user.click(screen.getByRole("button", { name: "Record refund" }));
    expect(await screen.findByText(/at most 0.00/)).toBeInTheDocument();
  });

  it("held money is refunded in full with a reason", async () => {
    const user = userEvent.setup();
    const refund = vi.spyOn(financeApi, "refundHeld").mockResolvedValue({});
    render(<RefundModal open onClose={() => {}} onDone={() => {}} target={{ kind: "held", id: "o1", label: "INV-0001", amount: 150000 }} />);
    expect(screen.getByText(/never applied to an invoice/)).toHaveTextContent("₦150,000");
    await user.type(screen.getByLabelText(/^Reason/), "Wrong amount");
    await user.click(screen.getByRole("button", { name: "Refund through Paystack" }));
    await waitFor(() => expect(refund).toHaveBeenCalledWith("o1", { reason: "Wrong amount" }));
  });
});

describe("Online payments page: refunds", () => {
  const held = { _id: "o1", reference: "IH-HELD", status: "review", amount: 200000, currency: "NGN", channel: null, review: "amount_mismatch", reviewNote: "mismatch", resolvedAt: null, createdAt: "2026-11-02T09:00:00Z", invoice: { number: "INV-0001" }, student: { name: "Ada Eze" }, payer: "Ngozi Eze", gatewayAmount: 150000, refunded: false, hasPayment: false };

  it("administrators can refund held money; accountants only mark it resolved", async () => {
    vi.spyOn(financeApi, "listOnline").mockResolvedValue({ data: { items: [held], attention: 1, totalPages: 1 } });
    role = "admin";
    const a = wrap(<OnlinePaymentsPage />);
    expect(await screen.findByRole("button", { name: "Refund" })).toBeInTheDocument();
    a.unmount();
    role = "accountant";
    wrap(<OnlinePaymentsPage />);
    await screen.findByRole("button", { name: "Mark resolved" });
    expect(screen.queryByRole("button", { name: "Refund" })).not.toBeInTheDocument();
  });

  it("lists refunds with who made them and how they ended", async () => {
    const user = userEvent.setup();
    vi.spyOn(financeApi, "listOnline").mockResolvedValue({ data: { items: [], attention: 0, totalPages: 1 } });
    const list = vi.spyOn(financeApi, "listRefunds").mockResolvedValue({ data: { items: [
      { _id: "r1", amount: 50000, currency: "NGN", reason: "Duplicate charge", method: "paystack", status: "processing", failureNote: null, createdAt: "2026-11-02T09:00:00Z", invoice: "INV-0001", receipt: "RCT-0002", student: "Ada Eze", by: "Head Teacher" },
      { _id: "r2", amount: 1000, currency: "NGN", reason: "Lunch overcharge", method: "manual", status: "failed", failureNote: "Bank rejected it", createdAt: "2026-11-02T09:00:00Z", invoice: "INV-0002", receipt: null, student: "Zain Musa", by: "Head Teacher" },
    ], totalPages: 1 } });
    wrap(<OnlinePaymentsPage />);
    await user.click(await screen.findByRole("tab", { name: "Refunds" }));
    expect(await screen.findByText("Duplicate charge")).toBeInTheDocument();
    expect(screen.getByText("With Paystack")).toBeInTheDocument();
    expect(screen.getByText("Bank rejected it")).toBeInTheDocument();
    expect(list).toHaveBeenCalled();
  });
});
