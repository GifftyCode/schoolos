import { useEffect, useState } from "react";
import { studentApi } from "../../api/studentApi";
import { financeApi } from "../../api/financeApi";
import { Tabs } from "../../components/ui/Tabs";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { InvoiceDetailModal } from "../../components/dashboard/InvoiceDetailModal";

export default function ParentFeesView() {
  const [children, setChildren] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingId, setViewingId] = useState(null);

  useEffect(() => {
    studentApi.myChildren().then(({ data }) => {
      setChildren(data.students);
      if (data.students.length > 0) setActiveId(data.students[0]._id);
      else setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setLoading(true);
    financeApi.listInvoices({ studentId: activeId }).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  }, [activeId]);

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-900">Fees</h1>
      <p className="mt-1 text-sm text-navy-500">Invoices and payment history.</p>

      {children.length === 0 ? (
        <p className="mt-6 text-sm text-navy-500">No children linked to your account yet.</p>
      ) : (
        <>
          {children.length > 1 && (
            <div className="mt-6">
              <Tabs
                tabs={children.map((c) => ({ label: `${c.user.firstName} ${c.user.lastName}`, value: c._id }))}
                active={activeId}
                onChange={setActiveId}
              />
            </div>
          )}

          <div className="mt-4">
            <DataTable
              loading={loading}
              rows={rows}
              emptyMessage="No invoices yet."
              columns={[
                { key: "number", header: "Invoice", render: (r) => (
                  <button onClick={() => setViewingId(r._id)} className="font-medium text-navy-900 hover:underline">
                    {r.invoiceNumber}
                  </button>
                ) },
                { key: "term", header: "Term", render: (r) => `${r.academicYearLabel}, ${r.termLabel}` },
                { key: "total", header: "Total", render: (r) => `${currency} ${r.totalAmount.toLocaleString()}` },
                { key: "balance", header: "Balance", render: (r) => `${currency} ${r.balance.toLocaleString()}` },
                { key: "due", header: "Due", render: (r) => new Date(r.dueDate).toLocaleDateString() },
                { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
              ]}
            />
          </div>
        </>
      )}

      {viewingId && (
        <InvoiceDetailModal invoiceId={viewingId} canManage={false} onClose={() => setViewingId(null)} />
      )}
    </div>
  );
}
