import { api } from "./axios";

export const financeApi = {
  summary: () => api.get("/finance/summary").then((r) => r.data),

  listFeeStructures: (params) => api.get("/finance/fee-structures", { params }).then((r) => r.data),
  createFeeStructure: (payload) => api.post("/finance/fee-structures", payload).then((r) => r.data),
  getFeeStructure: (id) => api.get(`/finance/fee-structures/${id}`).then((r) => r.data),
  updateFeeStructure: (id, payload) => api.patch(`/finance/fee-structures/${id}`, payload).then((r) => r.data),

  listInvoices: (params) => api.get("/finance/invoices", { params }).then((r) => r.data),
  createInvoice: (payload) => api.post("/finance/invoices", payload).then((r) => r.data),
  generateBulkInvoices: (payload) => api.post("/finance/invoices/bulk", payload).then((r) => r.data),
  getInvoice: (id) => api.get(`/finance/invoices/${id}`).then((r) => r.data),
  cancelInvoice: (id) => api.patch(`/finance/invoices/${id}/cancel`).then((r) => r.data),
  recordPayment: (id, payload) => api.post(`/finance/invoices/${id}/payments`, payload).then((r) => r.data),

  paymentOptions: () => api.get("/finance/payment-options").then((r) => r.data),
  payOnline: (invoiceId, amount) => api.post(`/finance/invoices/${invoiceId}/pay-online`, amount ? { amount } : {}).then((r) => r.data),
  verifyOnline: (reference) => api.get(`/finance/online-payments/${encodeURIComponent(reference)}/verify`).then((r) => r.data),
  listOnline: (params) => api.get("/finance/online-payments", { params }).then((r) => r.data),
  resolveOnline: (id) => api.post(`/finance/online-payments/${id}/resolve`).then((r) => r.data),

  setPlan: (invoiceId, installments) => api.put(`/finance/invoices/${invoiceId}/plan`, { installments }).then((r) => r.data),
  removePlan: (invoiceId) => api.delete(`/finance/invoices/${invoiceId}/plan`).then((r) => r.data),
  applyDiscount: (invoiceId, payload) => api.post(`/finance/invoices/${invoiceId}/discount`, payload).then((r) => r.data),
  refundPayment: (paymentId, payload) => api.post(`/finance/payments/${paymentId}/refund`, payload).then((r) => r.data),
  refundHeld: (onlinePaymentId, payload) => api.post(`/finance/online-payments/${onlinePaymentId}/refund`, payload).then((r) => r.data),
  listRefunds: (params) => api.get("/finance/refunds", { params }).then((r) => r.data),

  studentPayments: (studentId) => api.get(`/finance/payments/student/${studentId}`).then((r) => r.data),
  getReceipt: (paymentId) => api.get(`/finance/payments/${paymentId}/receipt`).then((r) => r.data),
};
