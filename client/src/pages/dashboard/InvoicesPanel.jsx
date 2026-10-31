import { useEffect, useState, useCallback } from "react";
import { Plus, Users } from "lucide-react";
import { financeApi } from "../../api/financeApi";
import { DataTable } from "../../components/ui/DataTable";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { InvoiceDetailModal } from "../../components/dashboard/InvoiceDetailModal";
import { CreateInvoiceModal } from "../../components/dashboard/CreateInvoiceModal";
import { BulkGenerateModal } from "../../components/dashboard/BulkGenerateModal";
import { formatCurrency, formatDay } from "@/lib/format";

const STATUS_OPTIONS = [
  ["", "All statuses"], ["unpaid", "Unpaid"], ["partially_paid", "Partially paid"],
  ["paid", "Paid"], ["overdue", "Overdue"], ["cancelled", "Cancelled"],
];

export default function InvoicesPanel({ currency }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [viewingId, setViewingId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    financeApi.listInvoices({ status: status || undefined, search: search || undefined })
      .then(({ data }) => setRows(data.items))
      .finally(() => setLoading(false));
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between py-4">
        <p className="text-sm text-fg-muted">Invoices issued to students.</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkOpen(true)}>
            <Users className="h-4 w-4" /> Bulk generate
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New invoice
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <TextField label="Search" placeholder="Invoice number..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-56">
          {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
      </div>

      <div className="mt-4">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No invoices match this filter."
          columns={[
            { key: "number", header: "Invoice", render: (r) => (
              <button onClick={() => setViewingId(r._id)} className="font-medium text-fg hover:underline">
                {r.invoiceNumber}
              </button>
            ) },
            { key: "student", header: "Student", render: (r) => `${r.student.user.firstName} ${r.student.user.lastName}` },
            { key: "term", header: "Term", render: (r) => `${r.academicYearLabel}, ${r.termLabel}` },
            { key: "total", header: "Total", render: (r) => formatCurrency(r.totalAmount, currency) },
            { key: "balance", header: "Balance", render: (r) => formatCurrency(r.balance, currency) },
            { key: "due", header: "Due", render: (r) => formatDay(r.dueDate) },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      </div>

      {viewingId && (
        <InvoiceDetailModal invoiceId={viewingId} canManage onClose={() => { setViewingId(null); load(); }} />
      )}
      {createOpen && (
        <CreateInvoiceModal onClose={() => setCreateOpen(false)} onCreated={() => { setCreateOpen(false); load(); }} />
      )}
      {bulkOpen && (
        <BulkGenerateModal onClose={() => setBulkOpen(false)} onGenerated={load} />
      )}
    </div>
  );
}
