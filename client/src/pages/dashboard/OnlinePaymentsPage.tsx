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
import { RefundModal } from "@/features/payments/RefundModal";

interface Row {
  _id: string; reference: string; status: string; amount: number; currency: string; channel: string | null; review: string | null; reviewNote: string | null;
  resolvedAt: string | null; createdAt: string; invoice: { number: string }; student: { name: string } | null; payer: string | null;
  gatewayAmount: number | null; refunded: boolean; hasPayment: boolean;
}
const TONE: Record<string, BadgeTone> = { paid: "success", pending: "neutral", processing: "neutral", failed: "danger", review: "warning" };
const LABEL: Record<string, string> = { paid: "Paid", pending: "Awaiting payment", processing: "Confirming", failed: "Failed", review: "Needs attention" };
const TABS = [{ value: "attention", label: "Needs attention" }, { value: "all", label: "All" }, { value: "paid", label: "Paid" }, { value: "failed", label: "Failed" }, { value: "refunds", label: "Refunds" }];
interface RefundRow { _id: string; amount: number; currency: string; reason: string; method: string; status: string; failureNote: string | null; createdAt: string; invoice: string | null; receipt: string | null; student: string | null; by: string | null }
const REFUND_TONE: Record<string, BadgeTone> = { processed: "success", processing: "neutral", failed: "danger" };
const REFUND_LABEL: Record<string, string> = { processed: "Refunded", processing: "With Paystack", failed: "Failed" };

export default function OnlinePaymentsPage() {
  const { user } = useAuth();
  const canResolve = ["super_admin", "admin", "accountant"].includes(user?.role ?? "");
  const canRefund = ["super_admin", "admin"].includes(user?.role ?? "");
  const [refunding, setRefunding] = useState<{ kind: "held"; id: string; label: string; amount: number } | null>(null);
  const [tab, setTab] = useState("attention");
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const params = { page, limit: 20, ...(tab === "attention" ? { attention: "true" } : tab === "all" ? {} : { status: tab }) };
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["finance", "online", tab, page],
    enabled: tab !== "refunds",
    queryFn: () => financeApi.listOnline(params).then((r: { data: { items: Row[]; attention: number; totalPages?: number } }) => r.data),
    placeholderData: keepPreviousData,
  });
  const refundsQuery = useQuery({
    queryKey: ["finance", "refunds", page],
    queryFn: () => financeApi.listRefunds({ page, limit: 20 }).then((r: { data: { items: RefundRow[]; totalPages?: number } }) => r.data),
    enabled: tab === "refunds",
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
      {tab === "refunds" ? (
        refundsQuery.isError ? <Alert type="error">{getErrorMessage(refundsQuery.error)}</Alert> : (
          <DataTable<RefundRow>
            loading={refundsQuery.isLoading}
            rows={refundsQuery.data?.items ?? []}
            caption="Refunds"
            emptyMessage="No refunds yet."
            columns={[
              { key: "when", header: "Date", render: (r) => formatDateTime(r.createdAt) },
              { key: "who", header: "Student", render: (r) => r.student ?? "—" },
              { key: "inv", header: "Invoice", render: (r) => <span>{r.invoice ?? "—"}{r.receipt && <span className="block text-xs text-fg-subtle">{r.receipt}</span>}</span> },
              { key: "amt", header: "Amount", align: "right", render: (r) => formatCurrency(r.amount, r.currency) },
              { key: "why", header: "Reason", render: (r) => <span className="block max-w-[14rem]">{r.reason}<span className="block text-xs text-fg-subtle">{r.method === "paystack" ? "Through Paystack" : "Returned by the school"} · {r.by}</span></span> },
              { key: "status", header: "Status", render: (r) => <span><Badge tone={REFUND_TONE[r.status] ?? "neutral"} dot>{REFUND_LABEL[r.status] ?? r.status}</Badge>{r.failureNote && <span className="mt-1 block max-w-[14rem] text-xs text-fg-muted">{r.failureNote}</span>}</span> },
            ]}
          />
        )
      ) : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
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
            ...(canResolve ? [{ key: "act", header: <span className="sr-only">Actions</span>, render: (r: Row) => r.review && !r.resolvedAt ? (
              <span className="flex flex-col items-end gap-2">
                {canRefund && r.status === "review" && !r.hasPayment && !r.refunded && (
                  <Button size="sm" onClick={() => setRefunding({ kind: "held", id: r._id, label: `${r.invoice.number} · ${r.reference}`, amount: r.gatewayAmount ?? r.amount })}>Refund</Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => resolve.mutate(r._id)} loading={resolve.isPending && resolve.variables === r._id}>Mark resolved</Button>
              </span>
            ) : null }] : []),
          ]}
        />
      )}
      <RefundModal open={Boolean(refunding)} onClose={() => setRefunding(null)} onDone={() => { void qc.invalidateQueries({ queryKey: ["finance"] }); toast.success("Refund sent to Paystack"); }} target={refunding} />
      {tab !== "refunds" && data && (data.totalPages ?? 1) > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="secondary" size="sm" disabled={page >= (data.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </>
  );
}
