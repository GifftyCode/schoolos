// The single source of truth for what an invoice's status SHOULD be right
// now, given its numbers and the current date. Persisted status is kept in
// sync on every real mutation (payment recorded, cancelled), but "became
// overdue purely because time passed" has no natural trigger without a
// background job — so API responses always run the invoice through this
// before sending it, rather than trusting a possibly-stale stored value.
export function computeInvoiceStatus(invoice) {
  if (invoice.status === "cancelled") return "cancelled";
  const balance = invoice.totalAmount - invoice.amountPaid;
  if (balance <= 0.004) return "paid"; // small epsilon for float rounding
  const isPastDue = new Date() > new Date(invoice.dueDate);
  if (invoice.amountPaid > 0) return isPastDue ? "overdue" : "partially_paid";
  return isPastDue ? "overdue" : "unpaid";
}

// Applies computeInvoiceStatus to a plain object/response without touching
// the database — used for list/get responses so a merely-time-based status
// change doesn't require writing to every invoice on every read.
export function withComputedStatus(invoiceObj) {
  return { ...invoiceObj, status: computeInvoiceStatus(invoiceObj) };
}
