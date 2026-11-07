import { useState } from "react";
import { Award, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatDay } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLES } from "@/utils/roles";
import { scholarshipApi } from "@/api/scholarshipApi";
import type { Scholarship, ScholarshipStatus } from "@/types/scholarships";
import { AwardModal } from "./AwardModal";
import { useScholarshipAction, useScholarshipSummary, useScholarships } from "./hooks";

const CAN_AWARD: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL];
export const describeAward = (s: Pick<Scholarship, "kind" | "value">) => (s.kind === "percent" ? `${s.value}%` : formatCurrency(s.value));

/** Scholarships, bursaries and concessions across the school: who holds what, what it has cost, and what needs a review. */
export function Scholarships() {
  const t = useT();
  const { user } = useAuth();
  const canAward = Boolean(user && CAN_AWARD.includes(user.role));
  const [status, setStatus] = useState<ScholarshipStatus | "">("active");
  const [search, setSearch] = useState("");
  const [reviewDue, setReviewDue] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const { data, isLoading, isError, error } = useScholarships(status, search, reviewDue);
  const summary = useScholarshipSummary();
  const act = useScholarshipAction(async ({ fn }: { fn: () => Promise<unknown>; done: string }) => fn());

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try { await act.mutateAsync({ fn, done }); toast.success(t(done)); } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const ask = (q: string) => window.prompt(t(q));

  return (
    <div className="space-y-5">
      {summary.data && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Awards", summary.data.awards], ["Active", summary.data.active], ["Taken off fees so far", formatCurrency(summary.data.totalApplied, undefined, { compact: true })], ["Reviews due soon", summary.data.reviewsDue]].map(([k, v]) => (
            <div key={String(k)} className="rounded-card border border-line bg-surface p-4 shadow-soft"><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t(String(k))}</dt><dd className="mt-1 font-display text-2xl text-fg">{v}</dd></div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <TextField label="Search" placeholder={t("Student or award")} value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
          <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as ScholarshipStatus | "")} className="w-44">
            <option value="">All</option><option value="active">Active</option><option value="suspended">Paused</option><option value="ended">Ended</option>
          </SelectField>
          <label className="flex items-center gap-2 pb-2.5 text-sm text-fg-muted"><input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={reviewDue} onChange={(e) => setReviewDue(e.target.checked)} /> {t("Review due in 30 days")}</label>
        </div>
        {canAward && <Button onClick={() => setAwarding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Award a scholarship</Button>}
      </div>

      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <Skeleton className="h-48 rounded-card" />}
      {data && data.length === 0 && <Card><EmptyState icon={Award} title="No scholarships here" description="Awards you make appear here, with what each has taken off the fees." /></Card>}

      <ul className="space-y-3">
        {data?.map((s) => (
          <li key={s._id}>
            <Card><CardContent className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-medium text-fg">{s.name} <span className="text-base text-fg-muted">· {describeAward(s)} {t("off")}</span></h2>
                  <p className="text-sm text-fg-muted">{s.student?.name} <span className="text-fg-subtle">{s.student?.studentId}{s.student?.className ? ` · ${s.student.className}` : ""}</span> · {s.academicYearLabel}{s.sponsor ? ` · ${t("funded by {name}", { name: s.sponsor })}` : ""}</p>
                </div>
                <Badge tone={s.status === "active" ? "success" : s.status === "suspended" ? "warning" : "neutral"}>{t(s.status === "suspended" ? "paused" : s.status)}</Badge>
              </div>
              <p className="text-sm text-fg">{t("Taken off {amount} across {n} invoice(s)", { amount: formatCurrency(s.totalApplied), n: s.invoices })}</p>
              {(s.conditions || s.reviewDate) && <p className="text-xs text-fg-subtle">{s.conditions}{s.conditions && s.reviewDate ? " · " : ""}{s.reviewDate ? t("Review {date}", { date: formatDay(s.reviewDate) }) : ""}</p>}
              {canAward && s.status !== "ended" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {s.status === "active" && <Button size="sm" variant="secondary" onClick={() => void run(async () => { const r = await scholarshipApi.apply(s._id); if (!r.applied.length) toast.info(t("Nothing to apply: no unpaid invoices need it.")); }, "Checked invoices")}>Apply to unpaid invoices</Button>}
                  {s.status === "active" && <Button size="sm" variant="secondary" onClick={() => { const r = ask("Why is it being paused? (optional)"); if (r !== null) void run(() => scholarshipApi.suspend(s._id, r || undefined), "Scholarship paused"); }}>Pause</Button>}
                  {s.status === "suspended" && <Button size="sm" variant="secondary" onClick={() => void run(() => scholarshipApi.reinstate(s._id), "Scholarship active again")}>Resume</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { const r = ask("Why is it ending? (optional)"); if (r !== null && window.confirm(t("End this scholarship? It can't be restarted."))) void run(() => scholarshipApi.end(s._id, r || undefined), "Scholarship ended"); }}>End</Button>
                </div>
              )}
            </CardContent></Card>
          </li>
        ))}
      </ul>
      <AwardModal open={awarding} onClose={() => setAwarding(false)} />
    </div>
  );
}
