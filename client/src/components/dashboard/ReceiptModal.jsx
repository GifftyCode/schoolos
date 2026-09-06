import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

export function ReceiptModal({ paymentId, onClose }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    financeApi.getReceipt(paymentId).then(({ data }) => setData(data));
  }, [paymentId]);

  if (!data) {
    return (
      <Modal open onClose={onClose} title="Loading…">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      </Modal>
    );
  }

  const { payment, school } = data;

  return (
    <Modal open onClose={onClose} title="Receipt" maxWidth="max-w-md">
      <div id="receipt-printable" className="rounded-lg border border-navy-100 p-6">
        <div className="text-center">
          <p className="font-display text-lg text-navy-900">{school.name}</p>
          {school.address && <p className="text-xs text-navy-500">{school.address}</p>}
        </div>

        <div className="mt-6 flex justify-between text-sm">
          <span className="text-navy-500">Receipt No.</span>
          <span className="font-medium text-navy-900">{payment.receiptNumber}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-navy-500">Date</span>
          <span className="text-charcoal">{new Date(payment.paidAt).toLocaleDateString()}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-navy-500">Student</span>
          <span className="text-charcoal">{payment.student.user.firstName} {payment.student.user.lastName} ({payment.student.studentId})</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-navy-500">Invoice</span>
          <span className="text-charcoal">{payment.invoice.invoiceNumber}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-navy-500">Method</span>
          <span className="text-charcoal capitalize">{payment.method.replace("_", " ")}</span>
        </div>
        {payment.reference && (
          <div className="flex justify-between text-sm">
            <span className="text-navy-500">Reference</span>
            <span className="text-charcoal">{payment.reference}</span>
          </div>
        )}

        <div className="mt-4 border-t border-navy-100 pt-4 text-center">
          <p className="text-xs uppercase tracking-wide text-navy-500">Amount received</p>
          <p className="font-display text-2xl text-navy-900">{school.currency} {payment.amount.toLocaleString()}</p>
        </div>

        {payment.recordedBy && (
          <p className="mt-4 text-center text-xs text-navy-400">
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
