import { useEffect, useState } from "react";
import { studentApi } from "../../api/studentApi";
import { financeApi } from "../../api/financeApi";
import { Tabs } from "../../components/ui/Tabs";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { InvoiceDetailModal } from "../../components/dashboard/InvoiceDetailModal";
import { PayOnlineModal } from "@/features/payments/PayOnlineModal";
import { Button } from "@/components/ui/Button";
import { downloadFile } from "@/lib/download";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { formatCurrency, formatDay } from "@/lib/format";
import { getRegion } from "@/lib/region";
import { ChildScholarships } from "@/features/scholarships/ChildScholarships";
import { useT } from "@/lib/i18n";

export default function ParentFeesView() {
  const t = useT();
  const [children, setChildren] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [currency, setCurrency] = useState(() => getRegion().currency);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingId, setViewingId] = useState(null);
  const [online, setOnline] = useState({ online: false, minimum: 100 });
  const [paying, setPaying] = useState(null);
  const [statementBusy, setStatementBusy] = useState(false);
  const downloadStatement = async () => {
    setStatementBusy(true);
    try { await downloadFile(`/finance/statement/${activeId}.pdf`, undefined, "Fee-statement.pdf"); }
    catch (err) { toast.error(getErrorMessage(err)); }
    finally { setStatementBusy(false); }
  };

  useEffect(() => {
    financeApi.paymentOptions().then(({ data }) => setOnline(data)).catch(() => {}); // no key / error: just no button
  }, []);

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
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Fees")}</h1>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">{t("Invoices and payment history.")}</p>
        {activeId && <Button size="sm" variant="secondary" loading={statementBusy} onClick={downloadStatement}>{t("Download statement (PDF)")}</Button>}
      </div>

      {children.length === 0 ? (
        <p className="mt-6 text-sm text-fg-muted">{t("No children linked to your account yet.")}</p>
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

          {activeId && <ChildScholarships studentId={activeId} />}

          <div className="mt-4">
            <DataTable
              loading={loading}
              rows={rows}
              emptyMessage="No invoices yet."
              columns={[
                { key: "number", header: "Invoice", render: (r) => (
                  <button onClick={() => setViewingId(r._id)} className="font-medium text-fg hover:underline">
                    {r.invoiceNumber}
                  </button>
                ) },
                { key: "term", header: "Term", render: (r) => `${r.academicYearLabel}, ${r.termLabel}` },
                { key: "total", header: "Total", render: (r) => formatCurrency(r.totalAmount, currency) },
                { key: "balance", header: "Balance", render: (r) => formatCurrency(r.balance, currency) },
                { key: "due", header: "Due", render: (r) => (r.nextDue ? (<span>{formatDay(r.nextDue.dueDate)}<span className="block text-xs text-fg-subtle">{r.nextDue.label}</span></span>) : formatDay(r.dueDate)) },
                { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
                ...(online.online ? [{ key: "pay", header: <span className="sr-only">{t("Pay")}</span>, align: "right", render: (r) => (
                  r.balance > 0 && r.status !== "cancelled"
                    ? <Button size="sm" onClick={() => setPaying(r)} aria-label={t("Pay invoice {number} online", { number: r.invoiceNumber })}>{t("Pay online")}</Button>
                    : null
                ) }] : []),
              ]}
            />
          </div>
        </>
      )}

      <PayOnlineModal open={Boolean(paying)} onClose={() => setPaying(null)} invoice={paying} currency={currency} minimum={online.minimum} />

      {viewingId && (
        <InvoiceDetailModal invoiceId={viewingId} canManage={false} onClose={() => setViewingId(null)} />
      )}
    </div>
  );
}
