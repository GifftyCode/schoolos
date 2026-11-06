import { useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert, UploadCloud, XCircle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { StatTile } from "@/components/charts/StatTile";
import { toast } from "@/components/ui/toast";
import { importApi } from "@/api/importApi";
import { buildCsv, downloadText } from "@/lib/csv";
import { cn } from "@/lib/cn";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ImportBatch, ImportKind, ImportPreview, ImportResult, ImportRow } from "@/types/import";
import { useMutation } from "@tanstack/react-query";
import { useRefreshPeople } from "./hooks";

const COPY: Record<ImportKind, { noun: string; plural: string; tip: string }> = {
  students: { noun: "student", plural: "students", tip: "One row per child, with at least one guardian's name and email. Dates are written day first, like 17/05/2013." },
  staff: { noun: "staff member", plural: "staff", tip: "One row per person, with their role (for example teacher, accountant, librarian). Administrators are added one by one." },
};
const TONE: Record<ImportRow["status"], BadgeTone> = { ok: "success", warning: "warning", error: "danger" };
const LABEL: Record<ImportRow["status"], string> = { ok: "Ready", warning: "Ready, check note", error: "Needs fixing" };

function PreviewTable({ rows }: { rows: ImportRow[] }) {
  const [onlyProblems, setOnlyProblems] = useState(rows.some((r) => r.status !== "ok"));
  const shown = onlyProblems ? rows.filter((r) => r.status !== "ok") : rows;
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-fg-muted">
        <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
        Show only rows that need attention
      </label>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
        <div className="max-h-[28rem] overflow-auto" tabIndex={0} role="region" aria-label="Rows found in your file">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Rows found in your file and whether each can be imported</caption>
            <thead className="sticky top-0 bg-sunken text-left text-xs uppercase tracking-wider text-fg-subtle"><tr><th scope="col" className="px-4 py-2.5">Line</th><th scope="col" className="px-4 py-2.5">Name</th><th scope="col" className="px-4 py-2.5">Result</th><th scope="col" className="px-4 py-2.5">What to know</th></tr></thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.line} className="align-top">
                  <td className="px-4 py-2.5 tabular-nums text-fg-subtle">{r.line}</td>
                  <td className="px-4 py-2.5 font-medium text-fg">{r.name}</td>
                  <td className="px-4 py-2.5"><Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge></td>
                  <td className="px-4 py-2.5 text-fg-muted">
                    {r.errors.map((e) => <p key={e} className="flex gap-1.5 text-danger"><XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{e}</p>)}
                    {r.warnings.map((w) => <p key={w} className="flex gap-1.5 text-warning"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{w}</p>)}
                    {!r.errors.length && !r.warnings.length && <span className="text-fg-subtle">All good</span>}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-fg-muted">Nothing to show.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** One-time passwords and invites, for the office to hand out. Exported so it can be tested. */
export function loginSheet(kind: ImportKind, r: ImportResult): string {
  return buildCsv([
    [kind === "students" ? "Student" : "Name", kind === "students" ? "Student ID" : "Staff ID", "Account", "Email (sign-in)", "Temporary password", "Invitation emailed"],
    ...r.credentials.map((c) => [c.forName, c.forId, c.role.replace("_", " "), c.email, c.tempPassword ?? "", c.invited ? "Yes" : "No"]),
  ]);
}

export function ImportWizard({ kind }: { kind: ImportKind }) {
  const c = COPY[kind];
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const check = useMutation({ mutationFn: (f: File) => importApi.preview(kind, f) });
  const refresh = useRefreshPeople();
  // Progress while the batches are being saved: how many rows are done out of the total.
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  /** Saves the file a few rows at a time (each new account takes a moment to secure), joining the answers together. */
  async function importAll(f: File) {
    setError(undefined);
    const all: ImportResult = { created: [], skipped: [], failed: [], credentials: [] };
    let offset: number | null = 0;
    try {
      while (offset !== null) {
        const batch: ImportBatch = await importApi.commit(kind, f, offset);
        all.created.push(...batch.created); all.skipped.push(...batch.skipped); all.failed.push(...batch.failed); all.credentials.push(...batch.credentials);
        offset = batch.nextOffset;
        setProgress({ done: offset ?? batch.total, total: batch.total });
      }
      toast.success(`${all.created.length} added`);
    } catch (e) {
      // Stopped part-way (e.g. the connection dropped). What was saved is kept: show it, and say how to carry on.
      setError(`${getErrorMessage(e)} ${all.created.length ? `${all.created.length} were added before it stopped. ` : ""}Choose the same file again: people already added are skipped.`);
    } finally {
      setProgress(null);
      refresh();
      if (all.created.length || all.skipped.length || all.failed.length) setResult(all);
    }
  }

  const reset = () => { setFile(null); setPreview(null); setResult(null); setError(undefined); if (input.current) input.current.value = ""; };
  const pick = (f: File | undefined) => {
    if (!f) return;
    setError(undefined); setPreview(null); setResult(null); setFile(f);
    check.mutate(f, { onSuccess: setPreview, onError: (e) => { setError(getErrorMessage(e)); setFile(null); } });
  };

  if (result) {
    const needLogin = result.credentials.filter((x) => x.tempPassword).length;
    return (
      <div className="space-y-5">
        {error && <Alert type="warning" title="The import stopped early">{error}</Alert>}
        <Alert type="success" title={`${result.created.length} ${result.created.length === 1 ? c.noun : c.plural} added`}>
          {result.skipped.length + result.failed.length > 0 ? `${result.skipped.length + result.failed.length} could not be added. Details below.` : "Everyone in your file is now in the system."}
        </Alert>
        {result.credentials.length > 0 && (
          <Card><CardContent className="space-y-3">
            <h2 className="font-display text-lg font-medium text-fg">Sign-in details</h2>
            <p className="text-sm text-fg-muted">
              {needLogin > 0 ? `${needLogin} account${needLogin === 1 ? " needs" : "s need"} a temporary password handed over; the rest were emailed an invitation.` : "Everyone was emailed an invitation to set their own password."}{" "}
              This sheet is shown only now, so download it and keep it private.
            </p>
            <Button onClick={() => downloadText(`${kind}-logins.csv`, loginSheet(kind, result))}><Download className="h-4 w-4" aria-hidden="true" /> Download sign-in sheet</Button>
          </CardContent></Card>
        )}
        {(result.skipped.length > 0 || result.failed.length > 0) && (
          <Card><CardContent className="space-y-2">
            <h2 className="font-display text-lg font-medium text-fg">Not added</h2>
            <ul className="space-y-1 text-sm">
              {result.skipped.map((s) => <li key={`s${s.line}`}><span className="font-medium text-fg">Line {s.line}, {s.name}:</span> <span className="text-fg-muted">{s.reasons.join("; ")}</span></li>)}
              {result.failed.map((f) => <li key={`f${f.line}`}><span className="font-medium text-fg">Line {f.line}, {f.name}:</span> <span className="text-danger">{f.reason}</span></li>)}
            </ul>
            <p className="text-sm text-fg-muted">Fix these in your spreadsheet and import the file again. People already added are recognised and skipped.</p>
          </CardContent></Card>
        )}
        <Button variant="secondary" onClick={reset}>Import another file</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Card><CardContent className="space-y-3">
        <h2 className="font-display text-lg font-medium text-fg">1. Get the template</h2>
        <p className="text-sm text-fg-muted">{c.tip} Already have a spreadsheet? Use its columns if the names are close; we&apos;ll tell you if anything is missing.</p>
        <Button variant="secondary" onClick={() => void importApi.template(kind).catch((e) => toast.error(getErrorMessage(e)))}><FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> Download template (opens in Excel)</Button>
      </CardContent></Card>

      <Card><CardContent className="space-y-3">
        <h2 className="font-display text-lg font-medium text-fg">2. Upload your file</h2>
        <p className="text-sm text-fg-muted">Upload your Excel file (.xlsx) or a CSV file. The first sheet is used. Up to 500 rows at a time.</p>
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
          className={cn("flex flex-col items-center gap-3 rounded-card border-2 border-dashed p-8 text-center transition-colors", dragging ? "border-accent bg-accent-soft" : "border-line-strong")}
        >
          <UploadCloud className="h-8 w-8 text-fg-subtle" aria-hidden="true" />
          <p className="text-sm text-fg-muted">{file ? file.name : "Drag your spreadsheet here, or"}</p>
          <label className="inline-flex cursor-pointer items-center rounded-control border border-line bg-surface px-4 py-2 text-sm font-medium text-fg shadow-soft focus-within:ring-2 focus-within:ring-focus hover:bg-sunken">
            Choose a file
            <input ref={input} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" aria-label="Choose a spreadsheet file" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        </div>
        {check.isPending && <p role="status" className="text-sm text-fg-muted">Checking your file…</p>}
        {error && <Alert type="error">{error}</Alert>}
      </CardContent></Card>

      {preview && (
        <section aria-label="Check your file" className="space-y-4">
          <h2 className="font-display text-lg font-medium text-fg">3. Check, then import</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Rows in file" value={preview.total} icon={FileSpreadsheet} />
            <StatTile label="Ready to import" value={preview.ready} icon={CheckCircle2} tone={preview.ready ? "success" : "default"} hint={preview.withWarnings ? `${preview.withWarnings} with a note` : undefined} />
            <StatTile label="Need fixing" value={preview.withErrors} icon={XCircle} tone={preview.withErrors ? "danger" : "default"} hint={preview.withErrors ? "Skipped unless fixed" : undefined} />
          </div>
          {preview.withErrors > 0 && <Alert type="warning">{preview.withErrors} row{preview.withErrors === 1 ? "" : "s"} can&apos;t be imported yet. You can import the {preview.ready} good one{preview.ready === 1 ? "" : "s"} now and fix the rest in your spreadsheet afterwards.</Alert>}
          <PreviewTable rows={preview.rows} />
          <div className="flex flex-wrap gap-3">
            <Button size="lg" disabled={preview.ready === 0 || progress !== null} loading={progress !== null} onClick={() => file && void importAll(file)}>
              Import {preview.ready} {preview.ready === 1 ? c.noun : c.plural}
            </Button>
            <Button variant="ghost" onClick={reset} disabled={progress !== null}>Start again</Button>
          </div>
          {progress && (
            <div role="progressbar" aria-label="Importing" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-premium" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
              <p className="text-sm text-fg-muted">Adding people… {progress.done} of {progress.total} rows. Please keep this page open.</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
