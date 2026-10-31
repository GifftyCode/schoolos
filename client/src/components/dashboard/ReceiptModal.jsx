import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { formatCurrency, formatDay } from "@/lib/format";

export function ReceiptModal({ paymentId, onClose }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    financeApi.getReceipt(paymentId).then(({ data }) => setData(data));
  }, [paymentId]);

  if (!data) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
      </Modal>
    );
  }

  const { payment, school } = data;

  return (
    <Modal open onClose={onClose} title="Receipt" maxWidth="max-w-md">
      <div id="receipt-printable" className="rounded-lg border border-line p-6">
        <div className="text-center">
          <p className="font-display text-lg text-fg">{school.name}</p>
          {school.address && <p className="text-xs text-fg-muted">{school.address}</p>}
        </div>

        <div className="mt-6 flex justify-between text-sm">
          <span className="text-fg-muted">Receipt No.</span>
          <span className="font-medium text-fg">{payment.receiptNumber}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-fg-muted">Date</span>
          <span className="text-fg">{formatDay(payment.paidAt)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-fg-muted">Student</span>
          <span className="text-fg">{payment.student.user.firstName} {payment.student.user.lastName} ({payment.student.studentId})</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-fg-muted">Invoice</span>
          <span className="text-fg">{payment.invoice.invoiceNumber}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-fg-muted">Method</span>
          <span className="text-fg capitalize">{payment.method.replace("_", " ")}</span>
        </div>
        {payment.reference && (
          <div className="flex justify-between text-sm">
            <span className="text-fg-muted">Reference</span>
            <span className="text-fg">{payment.reference}</span>
          </div>
        )}

        <div className="mt-4 border-t border-line pt-4 text-center">
          <p className="text-xs uppercase tracking-wide text-fg-muted">Amount received</p>
          <p className="font-display text-2xl text-fg">{formatCurrency(payment.amount, school.currency)}</p>
        </div>

        {payment.recordedBy && (
          <p className="mt-4 text-center text-xs text-fg-subtle">
            Recorded by {payment.recordedBy.firstName} {payment.recordedBy.lastName}
          </p>
        )}
      </div>

      <Button variant="outline" className="mt-4 w-full" onClick={() => window.print()}>
        Print
      </Button>
    </Modal>
  );
}
