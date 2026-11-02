import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { SelectField } from "../ui/SelectField";
import { Alert } from "../ui/Alert";
import { StatusBadge } from "../ui/StatusBadge";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { ReceiptModal } from "./ReceiptModal";
import { formatDay, formatNumber } from "@/lib/format";
import { useAuth } from "@/context/AuthContext";
import { RefundModal } from "@/features/payments/RefundModal";
import { PlanBuilder } from "@/features/payments/PlanBuilder";
import { Badge } from "../ui/Badge";

const APPROVERS = ["super_admin", "admin"];

export function InvoiceDetailModal({ invoiceId, canManage, onClose }) {
  const { user } = useAuth();
  const canApprove = canManage && APPROVERS.includes(user?.role);
  const [discount, setDiscount] = useState({ amount: "", reason: "" });
  const [refunding, setRefunding] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [payForm, setPayForm] = useState({ amount: "", method: "cash", reference: "", notes: "" });
  const [viewingReceiptId, setViewingReceiptId] = useState(null);

  const load = () => {
    financeApi.getInvoice(invoiceId).then(({ data }) => {
      setInvoice(data.invoice);
      setPayments(data.payments);
      setPayForm((f) => ({ ...f, amount: data.invoice.balance }));
    });
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [invoiceId]);

  const onRecordPayment = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await financeApi.recordPayment(invoiceId, { ...payForm, amount: Number(payForm.amount) });
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onDiscount = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await financeApi.applyDiscount(invoiceId, { amount: Number(discount.amount), reason: discount.reason });
      setDiscount({ amount: "", reason: "" });
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onCancel = async () => {
    setError("");
    setBusy(true);
    try {
      await financeApi.cancelInvoice(invoiceId);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // The discount given when the invoice was issued, apart from later adjustments (which are listed with who approved them).
  const initialDiscount = invoice ? invoice.discountAmount - (invoice.adjustments ?? []).reduce((sum, a) => sum + a.amount, 0) : 0;

  if (!invoice) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={invoice.invoiceNumber} maxWidth="max-w-xl">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium text-fg">{invoice.student.user.firstName} {invoice.student.user.lastName}</p>
          <p className="text-sm text-fg-muted">{invoice.academicYearLabel}, {invoice.termLabel} · Due {formatDay(invoice.dueDate)}</p>
        </div>
        <StatusBadge status={invoice.status} />
      </div>

      {error && <div className="mt-3"><Alert type="error">{error}</Alert></div>}

      <div className="mt-4 overflow-hidden rounded-lg border border-line">
        <table className="min-w-full divide-y divide-line text-sm">
          <tbody className="divide-y divide-line">
            {invoice.items.map((item, i) => (
              <tr key={i}>
                <td className="px-3 py-2 text-fg">{item.name}</td>
                <td className="px-3 py-2 text-right text-fg-muted">{formatNumber(item.amount)}</td>
              </tr>
            ))}
            {initialDiscount > 0.004 && (
              <tr>
                <td className="px-3 py-2 text-fg">Discount{invoice.discountReason ? ` (${invoice.discountReason})` : ""}</td>
                <td className="px-3 py-2 text-right text-danger">-{formatNumber(initialDiscount)}</td>
              </tr>
            )}
            {(invoice.adjustments ?? []).map((a, i) => (
              <tr key={`adj-${i}`}>
                <td className="px-3 py-2 text-fg">
                  <span className="capitalize">{a.kind}</span> ({a.reason})
                  {a.by?.firstName && <span className="block text-xs text-fg-subtle">Approved by {a.by.firstName} {a.by.lastName}, {formatDay(a.at)}</span>}
                </td>
                <td className="px-3 py-2 text-right text-danger">-{formatNumber(a.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-sunken/60 font-medium">
            <tr>
              <td className="px-3 py-2">Total</td>
              <td className="px-3 py-2 text-right">{formatNumber(invoice.totalAmount)}</td>
            </tr>
            <tr>
              <td className="px-3 py-2">Paid</td>
              <td className="px-3 py-2 text-right text-success">{formatNumber(invoice.amountPaid)}</td>
            </tr>
            <tr>
              <td className="px-3 py-2">Balance</td>
              <td className="px-3 py-2 text-right text-fg">{formatNumber(invoice.balance)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {invoice.schedule && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Payment plan</h3>
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line" aria-label="Payment plan">
            {invoice.schedule.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium text-fg">{r.label}</span>
                  <span className="block text-xs text-fg-subtle">Due {formatDay(r.dueDate)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-right text-fg">{formatNumber(r.amount)}{r.state === "partial" && <span className="block text-xs text-fg-subtle">{formatNumber(r.due)} left</span>}</span>
                  <Badge tone={{ paid: "success", partial: "warning", upcoming: "neutral", overdue: "danger" }[r.state]} dot>{{ paid: "Paid", partial: "Part paid", upcoming: "Upcoming", overdue: "Overdue" }[r.state]}</Badge>
                </span>
              </li>
            ))}
          </ul>
          {invoice.dueNow > 0 && <p className="mt-2 text-sm text-fg-muted">Due now: <strong className="text-fg">{formatNumber(invoice.dueNow)}</strong></p>}
        </div>
      )}

      <div className="mt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Payment history</h3>
        {payments.length === 0 ? (
          <p className="mt-1.5 text-sm text-fg-muted">No payments recorded yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {payments.map((p) => (
              <li key={p._id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {formatNumber(p.amount)} · {p.method.replace("_", " ")} · {formatDay(p.paidAt)}
                  {p.refundedAmount > 0 && <span className="block text-xs text-danger">{formatNumber(p.refundedAmount)} refunded</span>}
                </span>
                <span className="flex items-center gap-3">
                  <button onClick={() => setViewingReceiptId(p._id)} className="text-fg hover:underline">
                    View receipt
                  </button>
                  {canApprove && p.amount - (p.refundedAmount ?? 0) > 0.004 && (
                    <button
                      onClick={() => setRefunding({ kind: "payment", id: p._id, label: `${p.receiptNumber}, ${formatNumber(p.amount)} paid ${formatDay(p.paidAt)}`, refundable: Math.round((p.amount - (p.refundedAmount ?? 0)) * 100) / 100, online: p.method === "paystack" })}
                      className="text-danger hover:underline"
                      aria-label={`Refund payment ${p.receiptNumber}`}
                    >
                      Refund
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canManage && !["paid", "cancelled"].includes(invoice.status) && (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Record a payment</h3>
          <form onSubmit={onRecordPayment} className="mt-2 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Amount" type="number" min="0" max={invoice.balance} step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              <SelectField label="Method" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </SelectField>
            </div>
            <TextField label="Reference (optional)" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
            <Button type="submit" loading={busy}>Record payment</Button>
          </form>
        </div>
      )}

      {canManage && !["paid", "cancelled"].includes(invoice.status) && invoice.balance > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{invoice.plan ? "Change the payment plan" : "Offer a payment plan"}</h3>
          <p className="mb-3 mt-1 text-xs text-fg-subtle">Split {formatNumber(invoice.totalAmount)} into dated instalments. Parents are told, and reminders follow each instalment.</p>
          <PlanBuilder invoiceId={invoiceId} total={invoice.totalAmount} existing={invoice.schedule?.map((r) => ({ amount: r.amount, dueDate: r.dueDate }))} onSaved={load} />
        </div>
      )}

      {canApprove && !["paid", "cancelled"].includes(invoice.status) && invoice.balance > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Apply a discount or scholarship</h3>
          <form onSubmit={onDiscount} className="mt-2 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Amount to take off" type="number" min="0" max={invoice.balance} step="0.01" required value={discount.amount} onChange={(e) => setDiscount({ ...discount, amount: e.target.value })} hint="Up to the unpaid balance." />
              <TextField label="Reason" required value={discount.reason} onChange={(e) => setDiscount({ ...discount, reason: e.target.value })} placeholder="e.g. Staff child" />
            </div>
            <Button type="submit" variant="secondary" loading={busy}>Apply discount</Button>
          </form>
        </div>
      )}

      {canManage && invoice.amountPaid === 0 && invoice.status !== "cancelled" && (
        <Button variant="outline" onClick={onCancel} loading={busy} className="mt-4">Cancel invoice</Button>
      )}

      <RefundModal open={Boolean(refunding)} onClose={() => setRefunding(null)} onDone={load} target={refunding} />

      {viewingReceiptId && (
        <ReceiptModal paymentId={viewingReceiptId} onClose={() => setViewingReceiptId(null)} />
      )}
    </Modal>
  );
}
