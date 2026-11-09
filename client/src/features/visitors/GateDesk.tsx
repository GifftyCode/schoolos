import { useState } from "react";
import { DoorOpen, Download, LogOut, Plus, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { buildCsv, downloadText } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { visitorApi } from "@/api/visitorApi";
import type { Visit, VisitStatus } from "@/types/visitors";
import { CheckInModal } from "./CheckInModal";
import { useDesk, useVisitAction, useVisitLog } from "./hooks";
import { PURPOSE_LABEL } from "./labels";

const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—");

function download(rows: Visit[]) {
  const header = ["Badge", "Name", "Organisation", "Purpose", "Host", "Signed in"];
  downloadText(`on-site-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv([header, ...rows.map((r) => [r.badge, r.name, r.organisation, PURPOSE_LABEL[r.purpose], r.host?.name ?? "", r.checkedInAt ?? ""])]));
}

/** The gate: who is here now, who is expected, and a searchable log. */
export function GateDesk() {
  const t = useT();
  const [tab, setTab] = useState("here");
  const [signing, setSigning] = useState<{ expected: Visit | null } | null>(null);
  const desk = useDesk();
  const act = useVisitAction(async ({ fn }: { fn: () => Promise<unknown> }) => fn());
  const run = async (fn: () => Promise<unknown>, done: string) => { try { await act.mutateAsync({ fn }); toast.success(t(done)); } catch (err) { toast.error(getErrorMessage(err)); } };

  const here = desk.data?.onSite ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <dl className="flex flex-wrap gap-3">
          {[["On site now", here.length], ["Expected today", desk.data?.expected.length ?? 0], ["Left today", desk.data?.leftToday ?? 0]].map(([k, v]) => (
            <div key={String(k)} className="rounded-card border border-line bg-surface px-4 py-2.5 shadow-soft"><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t(String(k))}</dt><dd className="font-display text-2xl text-fg">{v}</dd></div>
          ))}
        </dl>
        <Button size="lg" onClick={() => setSigning({ expected: null })}><Plus className="h-5 w-5" aria-hidden="true" /> Sign in a visitor</Button>
      </div>

      <Tabs tabs={[{ value: "here", label: "Here now" }, { value: "expected", label: "Expected today" }, { value: "log", label: "Log" }]} active={tab} onChange={setTab} />
      {desk.isError && <Alert type="error">{getErrorMessage(desk.error)}</Alert>}
      {desk.isLoading && <Skeleton className="h-48 rounded-card" />}

      {tab === "here" && desk.data && (
        <section aria-label={t("Here now")} className="space-y-3">
          {here.length > 0 && <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => download(here)}><Download className="h-4 w-4" aria-hidden="true" /> {t("Download list (for roll call)")}</Button></div>}
          {here.length === 0 ? <Card><EmptyState icon={DoorOpen} title="Nobody is signed in" description="Visitors appear here from the moment they are signed in until they sign out." /></Card> : (
            <ul className="space-y-3">
              {here.map((v) => (
                <li key={v._id}>
                  <Card><CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-fg">{v.name} <Badge tone="info">{v.badge}</Badge>
                        {v.purpose === "collect_student" && (v.collectorVerified ? <Badge tone="success">{t("Authorised collector")}</Badge> : <Badge tone="danger"><TriangleAlert className="h-3 w-3" aria-hidden="true" /> {t("Not on the list")}</Badge>)}
                        {v.stale && <Badge tone="warning">{t("Still signed in from an earlier day")}</Badge>}
                      </p>
                      <p className="text-sm text-fg-muted">{t(PURPOSE_LABEL[v.purpose])}{v.student ? ` · ${v.student.name}` : ""}{v.host ? ` · ${t("to see {name}", { name: v.host.name })}` : ""}{v.organisation ? ` · ${v.organisation}` : ""} · {t("in at {time}", { time: hhmm(v.checkedInAt) })}{v.vehiclePlate ? ` · ${v.vehiclePlate}` : ""}</p>
                    </div>
                    <Button variant="secondary" onClick={() => void run(() => visitorApi.checkOut(v._id), "Signed out")}><LogOut className="h-4 w-4" aria-hidden="true" /> Sign visitor out</Button>
                  </CardContent></Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "expected" && desk.data && (
        <section aria-label={t("Expected today")}>
          {desk.data.expected.length === 0 ? <Card><EmptyState icon={DoorOpen} title="Nobody is expected today" description="Staff can tell the gate to expect a visitor, and they appear here." /></Card> : (
            <ul className="space-y-3">
              {desk.data.expected.map((v) => (
                <li key={v._id}>
                  <Card><CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="font-medium text-fg">{v.name}</p><p className="text-sm text-fg-muted">{t(PURPOSE_LABEL[v.purpose])}{v.host ? ` · ${t("to see {name}", { name: v.host.name })}` : ""}{v.organisation ? ` · ${v.organisation}` : ""} · {t("expected {time}", { time: hhmm(v.expectedAt) })}</p></div>
                    <div className="flex gap-2">
                      <Button onClick={() => setSigning({ expected: v })}>Sign visitor in</Button>
                      <Button variant="ghost" onClick={() => { const r = window.prompt(t("Why are they being turned away?")); if (r) void run(() => visitorApi.deny(v._id, r), "Recorded"); }}>Turn away</Button>
                    </div>
                  </CardContent></Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "log" && <VisitLog />}
      <CheckInModal open={Boolean(signing)} expected={signing?.expected ?? null} onClose={() => setSigning(null)} />
    </div>
  );
}

function VisitLog() {
  const t = useT();
  const [status, setStatus] = useState<VisitStatus | "">("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error } = useVisitLog(status, search, from, to, page);
  const pages = data ? Math.max(Math.ceil(data.total / 30), 1) : 1;
  return (
    <section aria-label={t("Log")} className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Search" placeholder={t("Name, badge, plate or organisation")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="w-64" />
        <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value as VisitStatus | ""); setPage(1); }} className="w-40">
          <option value="">All</option><option value="on_site">On site</option><option value="left">Left</option><option value="expected">Expected</option><option value="denied">Turned away</option><option value="cancelled">Cancelled</option>
        </SelectField>
        <TextField label="From" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <TextField label="To" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
      </div>
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      <DataTable loading={isLoading} rows={data?.items ?? []} emptyMessage="No visits match."
        columns={[
          { key: "b", header: "Badge", render: (r) => r.badge || "—" },
          { key: "n", header: "Visitor", render: (r) => <span><span className="font-medium text-fg">{r.name}</span>{r.organisation ? <span className="block text-xs text-fg-subtle">{r.organisation}</span> : null}</span> },
          { key: "p", header: "Purpose", render: (r) => `${t(PURPOSE_LABEL[r.purpose])}${r.student ? ` · ${r.student.name}` : ""}` },
          { key: "h", header: "Host", render: (r) => r.host?.name ?? "—" },
          { key: "i", header: "In", render: (r) => (r.checkedInAt ? formatDateTime(r.checkedInAt) : r.expectedAt ? `${t("expected")} ${formatDateTime(r.expectedAt)}` : "—") },
          { key: "o", header: "Out", render: (r) => (r.checkedOutAt ? formatDateTime(r.checkedOutAt) : "—") },
          { key: "s", header: "Status", render: (r) => <Badge tone={r.status === "on_site" ? "info" : r.status === "left" ? "neutral" : r.status === "denied" ? "danger" : "warning"}>{t(r.status === "on_site" ? "On site" : r.status === "denied" ? "Turned away" : r.status === "left" ? "Left" : r.status === "expected" ? "Expected" : "Cancelled")}</Badge> },
        ]} />
      {data && data.total > 30 && (
        <div className="flex items-center justify-between text-sm text-fg-muted">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>{t("Page {n} of {total}", { n: page, total: pages })}</span>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </section>
  );
}
