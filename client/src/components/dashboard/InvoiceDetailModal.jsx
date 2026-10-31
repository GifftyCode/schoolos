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

export function InvoiceDetailModal({ invoiceId, canManage, onClose }) {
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
            {invoice.discountAmount > 0 && (
              <tr>
                <td className="px-3 py-2 text-fg">Discount{invoice.discountReason ? ` (${invoice.discountReason})` : ""}</td>
                <td className="px-3 py-2 text-right text-danger">-{formatNumber(invoice.discountAmount)}</td>
              </tr>
            )}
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
                </span>
                <button onClick={() => setViewingReceiptId(p._id)} className="text-fg hover:underline">
                  View receipt
                </button>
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

      {canManage && invoice.amountPaid === 0 && invoice.status !== "cancelled" && (
        <Button variant="outline" onClick={onCancel} loading={busy} className="mt-4">Cancel invoice</Button>
      )}

      {viewingReceiptId && (
        <ReceiptModal paymentId={viewingReceiptId} onClose={() => setViewingReceiptId(null)} />
      )}
    </Modal>
  );
}
