import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { Tabs } from "@/components/ui/Tabs";
import { toast } from "@/components/ui/toast";
import { financeApi } from "@/api/financeApi";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useAuth } from "@/context/AuthContext";

interface Row {
  _id: string; reference: string; status: string; amount: number; currency: string; channel: string | null; review: string | null; reviewNote: string | null;
  resolvedAt: string | null; createdAt: string; invoice: { number: string }; student: { name: string } | null; payer: string | null;
}
const TONE: Record<string, BadgeTone> = { paid: "success", pending: "neutral", processing: "neutral", failed: "danger", review: "warning" };
const LABEL: Record<string, string> = { paid: "Paid", pending: "Awaiting payment", processing: "Confirming", failed: "Failed", review: "Needs attention" };
const TABS = [{ value: "attention", label: "Needs attention" }, { value: "all", label: "All" }, { value: "paid", label: "Paid" }, { value: "failed", label: "Failed" }];

export default function OnlinePaymentsPage() {
  const { user } = useAuth();
  const canResolve = ["super_admin", "admin", "accountant"].includes(user?.role ?? "");
  const [tab, setTab] = useState("attention");
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const params = { page, limit: 20, ...(tab === "attention" ? { attention: "true" } : tab === "all" ? {} : { status: tab }) };
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["finance", "online", tab, page],
    queryFn: () => financeApi.listOnline(params).then((r: { data: { items: Row[]; attention: number; totalPages?: number } }) => r.data),
    placeholderData: keepPreviousData,
  });
  const resolve = useMutation({
    mutationFn: (id: string) => financeApi.resolveOnline(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["finance", "online"] }); toast.success("Marked as resolved"); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Online payments" description="Card and bank payments parents made through Paystack." />
      {data && data.attention > 0 && tab !== "attention" && (
        <Alert type="warning" className="mb-4">{data.attention} payment{data.attention === 1 ? "" : "s"} need{data.attention === 1 ? "s" : ""} your attention.</Alert>
      )}
      <Tabs tabs={TABS} active={tab} onChange={(v) => { setTab(v); setPage(1); }} className="mb-6" />
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<Row>
          loading={isLoading}
          rows={data?.items ?? []}
          caption="Online payments"
          emptyMessage={tab === "attention" ? "Nothing needs attention." : "No online payments yet."}
          columns={[
            { key: "when", header: "Started", render: (r) => formatDateTime(r.createdAt) },
            { key: "who", header: "Student / paid by", render: (r) => <span>{r.student?.name ?? "—"}<span className="block text-xs text-fg-subtle">{r.payer}</span></span> },
            { key: "inv", header: "Invoice", render: (r) => <span>{r.invoice.number}<code className="block max-w-[11rem] truncate text-[0.6875rem] text-fg-subtle" title={r.reference}>{r.reference}</code></span> },
            { key: "amt", header: "Amount", align: "right", render: (r) => formatCurrency(r.amount, r.currency) },
            { key: "status", header: "Status", render: (r) => (
              <span>
                <Badge tone={TONE[r.status] ?? "neutral"} dot>{LABEL[r.status] ?? r.status}</Badge>
                {r.review && <span className="mt-1 block max-w-[16rem] text-xs text-fg-muted">{r.reviewNote}{r.resolvedAt && " (resolved)"}</span>}
              </span>
            ) },
            ...(canResolve ? [{ key: "act", header: <span className="sr-only">Actions</span>, render: (r: Row) => r.review && !r.resolvedAt
              ? <Button size="sm" variant="secondary" onClick={() => resolve.mutate(r._id)} loading={resolve.isPending && resolve.variables === r._id}>Mark resolved</Button> : null }] : []),
          ]}
        />
      )}
      {data && (data.totalPages ?? 1) > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="secondary" size="sm" disabled={page >= (data.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </>
  );
}
