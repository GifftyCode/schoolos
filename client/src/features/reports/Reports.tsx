import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { reportsApi } from "@/api/reportsApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ReportInfo } from "@/types/reports";

function ReportCard({ report }: { report: ReportInfo }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(report.filters.map((f) => [f.key, f.default ?? ""])));
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function download() {
    setBusy(true);
    try { await reportsApi.download(report.id, values); toast.success("Report downloaded"); }
    catch (e) { toast.error(getErrorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-full bg-accent-soft p-2 text-accent-strong"><FileSpreadsheet className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <h2 className="font-display text-lg font-medium text-fg">{report.title}</h2>
            <p className="text-sm text-fg-muted">{report.description}</p>
          </div>
        </div>
        {report.filters.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {report.filters.map((f) => f.type === "select" ? (
              <SelectField key={f.key} label={f.label} value={values[f.key]} onChange={set(f.key)}>
                {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </SelectField>
            ) : (
              <TextField key={f.key} label={f.label} type={f.type === "date" ? "date" : "text"} value={values[f.key]} onChange={set(f.key)} placeholder={f.placeholder} />
            ))}
          </div>
        )}
        <div className="mt-auto pt-1">
          <Button onClick={() => void download()} loading={busy} aria-label={`Download spreadsheet: ${report.title}`}><Download className="h-4 w-4" aria-hidden="true" /> Download spreadsheet</Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function Reports() {
  const q = useQuery({ queryKey: ["reports"], queryFn: () => reportsApi.list(), staleTime: 5 * 60_000 });
  if (q.isLoading) return <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading reports">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56" />)}</div>;
  if (q.isError) return <Alert type="error">{getErrorMessage(q.error)}</Alert>;
  const reports = q.data ?? [];
  if (reports.length === 0) return <EmptyState title="No reports for your role" description="Ask an administrator if you need access to a report." />;
  return (
    <div className="space-y-5">
      <Alert type="info">Reports open in Excel, Google Sheets or Numbers. They contain personal information, so keep downloaded files private. Every download is recorded in the audit trail.</Alert>
      <div className="grid gap-4 md:grid-cols-2">{reports.map((r) => <ReportCard key={r.id} report={r} />)}</div>
    </div>
  );
}
