import { useState } from "react";
import { Download, Receipt } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { monthLabel } from "@/features/payroll/format";
import { usePayslips } from "@/features/payroll/hooks";

export default function PayslipsPage() {
  const { data, isLoading, isError, error } = usePayslips();
  const [busy, setBusy] = useState<string | null>(null);
  const get = async (period: string) => {
    setBusy(period);
    try { await downloadFile(`/payroll/me/payslips/${period}.pdf`, undefined, `Payslip_${period}.pdf`); } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(null); }
  };
  return (
    <>
      <PageHeader title="Payslips" description="Your pay for each month, once it has been approved. Only you and payroll can see these." />
      {isLoading ? <Skeleton className="h-40" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Payslips">
          {data.map((p) => (
            <li key={p.period} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span>
                <span className="block font-medium text-fg">{monthLabel(p.period)}</span>
                <span className="block text-xs text-fg-subtle">Gross {formatCurrency(p.gross)} · deductions {formatCurrency(p.deductions)}</span>
              </span>
              <span className="flex items-center gap-4">
                <span className="text-right"><span className="block font-medium text-fg">{formatCurrency(p.net)}</span><span className="block text-xs text-fg-subtle">net pay</span></span>
                <Badge tone={p.status === "paid" ? "success" : "info"} dot>{p.status === "paid" ? "Paid" : "Awaiting payment"}</Badge>
                <Button size="sm" variant="secondary" loading={busy === p.period} onClick={() => get(p.period)} aria-label={`Download ${monthLabel(p.period)} payslip`}><Download className="h-4 w-4" aria-hidden="true" /> PDF</Button>
              </span>
            </li>
          ))}
        </ul></Card>
      ) : <EmptyState icon={Receipt} headingLevel={2} title="No payslips yet" description="Your payslip will appear here, and you'll be notified, as soon as each month's payroll is approved." />}
    </>
  );
}
