import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { Tabs } from "../../components/ui/Tabs";
import InvoicesPanel from "./InvoicesPanel";
import FeeStructuresPanel from "./FeeStructuresPanel";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";

export default function FinanceDashboard() {
  const { user } = useAuth();
  const canManage = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT].includes(user?.role);
  const [tab, setTab] = useState("invoices");
  const [summary, setSummary] = useState(null);

  useEffect(() => { financeApi.summary().then(({ data }) => setSummary(data)); }, []);

  const cards = summary && [
    { label: "Total revenue", value: `${summary.currency} ${summary.totalRevenue.toLocaleString()}` },
    { label: "Revenue this term", value: `${summary.currency} ${summary.revenueThisTerm.toLocaleString()}` },
    { label: "Outstanding fees", value: `${summary.currency} ${summary.outstandingFees.toLocaleString()}` },
    { label: "Overdue invoices", value: summary.invoiceCounts.overdue },
    { label: "Paid invoices", value: summary.invoiceCounts.paid },
  ];

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-900">Finance</h1>
      <p className="mt-1 text-sm text-navy-500">Fees, invoices and payments.</p>

      {cards && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {cards.map((c) => (
            <div key={c.label} className="rounded-lg border border-navy-100 bg-white p-4">
              <p className="text-xs uppercase tracking-wide text-navy-500">{c.label}</p>
              <p className="mt-1 font-display text-xl text-navy-900">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6">
        <Tabs
          tabs={[
            { label: "Invoices", value: "invoices" },
            { label: "Fee Structures", value: "structures" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div className="mt-2">
        {tab === "invoices" ? (
          <InvoicesPanel currency={summary?.currency || "NGN"} />
        ) : (
          <FeeStructuresPanel canManage={canManage} />
        )}
      </div>
    </div>
  );
}
