import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { libraryApi } from "@/api/libraryApi";
import { formatCurrency, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { FineItem, LibrarySettings, LoanItem } from "@/types/library";
import { useFines, useLibraryMutation, useLibrarySettings, useLoans } from "./hooks";

export function LoansList() {
  const [status, setStatus] = useState("active");
  const [q, setQ] = useState("");
  const { data, isLoading, isError, error } = useLoans(status, q);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48"><SelectField label="Show" value={status} onChange={(e) => setStatus(e.target.value)}><option value="active">Out now</option><option value="overdue">Overdue</option><option value="returned">Returned</option></SelectField></div>
        <div className="min-w-[14rem] flex-1"><TextField label="Search loans" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Borrower, book or barcode" /></div>
      </div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<LoanItem> loading={isLoading} rows={data?.items ?? []} caption="Loans" emptyMessage={status === "overdue" ? "Nothing is overdue." : "No loans here."} columns={[
          { key: "book", header: "Book", render: (l) => <span>{l.book.title}<span className="block font-mono text-xs text-fg-subtle">{l.barcode}</span></span> },
          { key: "who", header: "Borrower", render: (l) => l.borrower?.name ?? "" },
          { key: "due", header: status === "returned" ? "Returned" : "Due", render: (l) => (l.returnedAt ? <span>{formatDay(l.returnedAt)}{l.outcome && l.outcome !== "returned" && <Badge tone="danger" className="ml-2">{l.outcome}</Badge>}</span> : l.overdueDays > 0 ? <Badge tone="danger" dot>{formatDay(l.dueDate)} · {l.overdueDays}d late</Badge> : formatDay(l.dueDate)) },
        ]} />
      )}
    </div>
  );
}

export function FinesList() {
  const [status, setStatus] = useState("unpaid");
  const { data, isLoading, isError, error } = useFines(status);
  const pay = useLibraryMutation((id: string) => libraryApi.payFine(id));
  const waive = useLibraryMutation((v: { id: string; note: string }) => libraryApi.waiveFine(v.id, v.note));
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); } };
  const doWaive = (f: FineItem) => {
    const note = window.prompt(`Why is the ${formatCurrency(f.amount, f.currency)} fine for ${f.borrower} being waived?`);
    if (note && note.trim().length >= 3) void act(() => waive.mutateAsync({ id: f._id, note: note.trim() }), "Fine waived");
  };
  return (
    <div className="space-y-4">
      <div className="w-48"><SelectField label="Show" value={status} onChange={(e) => setStatus(e.target.value)}><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="waived">Waived</option></SelectField></div>
      {isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : (
        <DataTable<FineItem> loading={isLoading} rows={data?.items ?? []} caption="Fines" emptyMessage="No fines here." columns={[
          { key: "who", header: "Borrower", render: (f) => <span>{f.borrower}<span className="block text-xs text-fg-subtle">{f.book}</span></span> },
          { key: "why", header: "Reason", render: (f) => <span className="capitalize">{f.reason}</span> },
          { key: "amt", header: "Amount", align: "right", render: (f) => formatCurrency(f.amount, f.currency) },
          { key: "act", header: <span className="sr-only">Actions</span>, align: "right", render: (f) => f.status === "unpaid" ? (
            <span className="flex justify-end gap-2">
              <Button size="sm" onClick={() => act(() => pay.mutateAsync(f._id), "Marked as paid")} aria-label={`Mark ${f.borrower}'s fine as paid`}>Paid</Button>
              <Button size="sm" variant="ghost" onClick={() => doWaive(f)} aria-label={`Waive ${f.borrower}'s fine`}>Waive</Button>
            </span>
          ) : <span className="text-xs text-fg-subtle capitalize">{f.status}{f.resolution ? `: ${f.resolution}` : ""}</span> },
        ]} />
      )}
    </div>
  );
}

const FIELDS: { key: keyof LibrarySettings; label: string; hint?: string; step?: string }[] = [
  { key: "studentLoanDays", label: "Student loan period (days)" }, { key: "staffLoanDays", label: "Staff loan period (days)" },
  { key: "studentMaxLoans", label: "Books a student may have" }, { key: "staffMaxLoans", label: "Books a staff member may have" },
  { key: "maxRenewals", label: "Renewals allowed" }, { key: "dueSoonDays", label: "Remind this many days before due" },
  { key: "finePerDay", label: "Fine per day late", step: "0.01" }, { key: "maxOverdueFine", label: "Most one late fine can reach", step: "0.01" },
  { key: "blockAboveFine", label: "Stop lending above this owed", step: "0.01", hint: "Fines owed over this amount block further borrowing." },
];

export function LibrarySettingsPanel() {
  const { data, isLoading } = useLibrarySettings();
  const [d, setD] = useState<Record<string, string> | null>(null);
  const save = useLibraryMutation((s: LibrarySettings) => libraryApi.saveSettings(s));
  useEffect(() => { if (data) setD(Object.fromEntries(FIELDS.map((f) => [f.key, String(data[f.key])]))); }, [data]);
  if (isLoading || !d) return <Skeleton className="h-64" />;
  const submit = async () => {
    try { await save.mutateAsync(Object.fromEntries(FIELDS.map((f) => [f.key, Number(d[f.key])])) as unknown as LibrarySettings); toast.success("Library settings saved"); } catch (e) { toast.error(getErrorMessage(e)); }
  };
  return (
    <Card className="max-w-3xl"><CardContent className="space-y-5 pt-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => <TextField key={f.key} label={f.label} type="number" min="0" step={f.step ?? "1"} value={d[f.key]} onChange={(e) => setD({ ...d, [f.key]: e.target.value })} hint={f.hint} />)}
      </div>
      <Button onClick={submit} loading={save.isPending}>Save settings</Button>
    </CardContent></Card>
  );
}
