import { formatCurrency, formatNumber } from "@/lib/format";
import { StatTile } from "@/components/charts/StatTile";
import { PageHeader } from "@/components/layout/PageHeader";
import { Wallet, Landmark, AlertCircle, CheckCircle2, CalendarRange } from "lucide-react";
import { useEffect, useState } from "react";
import { financeApi } from "../../api/financeApi";
import { Tabs } from "../../components/ui/Tabs";
import InvoicesPanel from "./InvoicesPanel";
import FeeStructuresPanel from "./FeeStructuresPanel";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { getRegion } from "@/lib/region";

export default function FinanceDashboard() {
  const { user } = useAuth();
  const canManage = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT].includes(user?.role);
  const [tab, setTab] = useState("invoices");
  const [summary, setSummary] = useState(null);

  useEffect(() => { financeApi.summary().then(({ data }) => setSummary(data)); }, []);

  return (
    <div>
      <PageHeader title="Finance" description="Fees, invoices and payments." />

      {summary && (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          <StatTile label="Total revenue" icon={Wallet} value={formatCurrency(summary.totalRevenue, summary.currency, { compact: true })} />
          <StatTile label="Revenue this term" icon={CalendarRange} value={formatCurrency(summary.revenueThisTerm, summary.currency, { compact: true })} />
          <StatTile label="Outstanding fees" icon={Landmark} value={formatCurrency(summary.outstandingFees, summary.currency, { compact: true })} />
          <StatTile label="Overdue invoices" icon={AlertCircle} value={formatNumber(summary.invoiceCounts.overdue)} tone={summary.invoiceCounts.overdue ? "danger" : "default"} hint={summary.invoiceCounts.overdue ? "Needs follow-up" : "All caught up"} />
          <StatTile label="Paid invoices" icon={CheckCircle2} value={formatNumber(summary.invoiceCounts.paid)} />
        </div>
      )}

      <div>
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
          <InvoicesPanel currency={summary?.currency || getRegion().currency} />
        ) : (
          <FeeStructuresPanel canManage={canManage} />
        )}
      </div>
    </div>
  );
}
