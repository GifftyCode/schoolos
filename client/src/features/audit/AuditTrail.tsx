import { useState } from "react";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Pagination } from "@/components/ui/Pagination";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { auditApi } from "@/api/auditApi";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLES } from "@/utils/roles";
import type { AuditEntry, AuditFilters } from "@/types/audit";
import { useAudit } from "./hooks";

const EMPTY: AuditFilters = { kind: "", outcome: "", category: "", q: "", from: "", to: "" };
const OUTCOME: Record<string, { label: string; tone: BadgeTone }> = { ok: { label: "Done", tone: "success" }, denied: { label: "Refused", tone: "danger" }, failed: { label: "Failed", tone: "warning" } };
const AUTH_LABEL: Record<string, string> = { "auth.login": "Signed in", "auth.login_failed": "Sign-in failed", "auth.logout": "Signed out", "auth.password_changed": "Changed password" };
const VERB: Record<string, string> = { POST: "Created or submitted", PUT: "Changed", PATCH: "Changed", DELETE: "Removed", GET: "Downloaded" };

/** "POST /api/boarding/exeats/:id/decision" → "Created or submitted · exeats / :id / decision" */
export function describeAction(e: Pick<AuditEntry, "action" | "method">): string {
  if (AUTH_LABEL[e.action]) return AUTH_LABEL[e.action];
  const path = e.action.replace(/^[A-Z]+ \/api\/[^/]+\/?/, "").replace(/\//g, " / ");
  return `${VERB[e.method] ?? e.method}${path ? ` · ${path}` : ""}`;
}
const label = (s: string) => s.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());

export function AuditTrail() {
  const { user } = useAuth();
  const canExport = user?.role === ROLES.ADMIN || user?.role === ROLES.SUPER_ADMIN;
  const [f, setF] = useState<AuditFilters>(EMPTY);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const q = useAudit(f, page);
  const set = (k: keyof AuditFilters) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };

  const columns: Column<AuditEntry>[] = [
    { key: "at", header: "When", render: (e) => <span className="whitespace-nowrap">{formatDateTime(e.at)}</span> },
    { key: "who", header: "Who", render: (e) => (<div><div className="font-medium text-fg">{e.actorName || "Not signed in"}</div>{e.actorRole && <div className="text-xs text-fg-subtle">{label(e.actorRole)}</div>}</div>) },
    { key: "what", header: "What", render: (e) => (<div><div className="text-fg">{describeAction(e)}</div>{e.detail && <div className="text-xs text-fg-subtle">{e.detail}</div>}</div>) },
    { key: "area", header: "Area", render: (e) => label(e.category) },
    { key: "outcome", header: "Result", render: (e) => <Badge tone={OUTCOME[e.outcome].tone}>{OUTCOME[e.outcome].label}</Badge> },
    { key: "ip", header: "From", render: (e) => <span className="text-xs text-fg-subtle">{e.ip}</span> },
  ];

  async function download() {
    setBusy(true);
    try { await auditApi.exportCsv(f); } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <Alert type="info">Every change, sign-in and download is recorded here with who did it and when. Entries can&apos;t be edited or deleted. What people typed (passwords, marks, health notes) is never kept, only what was done.</Alert>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <TextField label="Search" value={f.q} onChange={(e) => set("q")(e.target.value)} placeholder="Name or action" className="lg:col-span-2" />
        <SelectField label="Type" value={f.kind} onChange={(e) => set("kind")(e.target.value)}>
          <option value="">Everything</option><option value="change">Changes</option><option value="auth">Sign-ins</option><option value="access">Downloads</option>
        </SelectField>
        <SelectField label="Result" value={f.outcome} onChange={(e) => set("outcome")(e.target.value)}>
          <option value="">Any</option><option value="ok">Done</option><option value="denied">Refused</option><option value="failed">Failed</option>
        </SelectField>
        <SelectField label="Area" value={f.category} onChange={(e) => set("category")(e.target.value)}>
          <option value="">All areas</option>
          {(q.data?.categories ?? []).map((c) => <option key={c} value={c}>{label(c)}</option>)}
        </SelectField>
        <div className="flex items-end">{canExport && <Button variant="secondary" onClick={() => void download()} loading={busy} className="w-full"><Download className="h-4 w-4" aria-hidden="true" /> Export CSV</Button>}</div>
        <TextField label="From" type="date" value={f.from} onChange={(e) => set("from")(e.target.value)} />
        <TextField label="To" type="date" value={f.to} onChange={(e) => set("to")(e.target.value)} />
      </div>
      {q.isError ? <Alert type="error">{getErrorMessage(q.error)}</Alert> : (
        <>
          <DataTable caption="Audit trail" columns={columns} rows={q.data?.items ?? []} loading={q.isLoading} emptyMessage="Nothing matches those filters." />
          {q.data && <Pagination page={q.data.pagination.page} totalPages={q.data.pagination.totalPages} total={q.data.pagination.total} onPageChange={setPage} />}
        </>
      )}
    </div>
  );
}
