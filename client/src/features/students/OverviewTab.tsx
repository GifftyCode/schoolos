import { useI18n } from "@/lib/i18n";
import { Award, ClipboardCheck, GraduationCap, Landmark } from "lucide-react";
import { StatTile } from "@/components/charts/StatTile";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDay, formatPercent } from "@/lib/format";
import type { StudentProfile } from "./api";
import { CATEGORY_LABEL, KIND_META } from "./meta";

const ordinal = (n: number, lang: string) => {
  if (lang === "fr") return n === 1 ? "1er" : `${n}e`;
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th")}`;
};

export function OverviewTab({ profile }: { profile: StudentProfile }) {
  const { t, lang } = useI18n();
  const { overview: o, access } = profile;
  const term = o.term;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Attendance, 30 days"
          icon={ClipboardCheck}
          value={formatPercent(o.attendance.rate)}
          tone={o.attendance.rate !== null && o.attendance.rate < 90 ? "warning" : "default"}
          hint={o.attendance.total ? t("{absent} absent · {late} late", { absent: o.attendance.absent, late: o.attendance.late }) : "No registers yet"}
        />
        <StatTile
          label="Term average"
          icon={GraduationCap}
          value={term?.overallAverage !== null && term?.overallAverage !== undefined ? formatPercent(term.overallAverage) : "—"}
          hint={term?.overallGrade ? `${t("Grade")} ${term.overallGrade.grade}${term.position ? ` · ${t("{rank} of {size}", { rank: ordinal(term.position, lang), size: term.rankedStudents })}` : ""}` : "No approved results yet"}
        />
        {o.behaviour && (
          <StatTile
            label="Behaviour points"
            icon={Award}
            value={`${o.behaviour.net > 0 ? "+" : ""}${o.behaviour.net}`}
            tone={o.behaviour.net < 0 ? "warning" : "default"}
            hint={t("{merits} merits · {concerns} concerns", { merits: o.behaviour.merits, concerns: o.behaviour.concerns })}
          />
        )}
        {o.fees && (
          <StatTile
            label="Fees outstanding"
            icon={Landmark}
            value={formatCurrency(o.fees.outstanding, o.fees.currency, { compact: true })}
            tone={o.fees.outstanding > 0 ? "warning" : "success"}
            hint={o.fees.outstanding > 0 ? "See Fees for invoices" : "Fully paid"}
          />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent>
            <h2 className="font-display text-lg font-medium text-fg">{t("Results this term")}</h2>
            <p className="mb-3 text-xs text-fg-subtle">{term?.label ?? t("No class assigned yet")} · {t("approved results only")}</p>
            {!term || term.subjects.length === 0 ? (
              <p className="text-sm text-fg-muted">{t("No approved results yet.")}</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">{t("Subject averages this term")}</caption>
                <thead className="text-left text-xs uppercase tracking-wider text-fg-subtle">
                  <tr><th scope="col" className="pb-2 font-semibold">{t("Subject")}</th><th scope="col" className="pb-2 text-right font-semibold">{t("Average")}</th><th scope="col" className="pb-2 text-right font-semibold">{t("Grade")}</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {term.subjects.map((s) => (
                    <tr key={s.name}>
                      <th scope="row" className="py-2 text-left font-medium text-fg">{s.name}</th>
                      <td className="py-2 text-right tabular-nums text-fg-muted">{formatPercent(s.average)}</td>
                      <td className="py-2 text-right font-medium text-fg">{s.grade?.grade ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {access.behaviour && (
          <Card>
            <CardContent>
              <h2 className="mb-3 font-display text-lg font-medium text-fg">{t("Recent behaviour")}</h2>
              {!o.behaviour || o.behaviour.recent.length === 0 ? (
                <p className="text-sm text-fg-muted">{t("Nothing recorded this year.")}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {o.behaviour.recent.map((r) => {
                    const { Icon, chip, label } = KIND_META[r.kind];
                    return (
                      <li key={r._id} className="flex gap-3 py-2.5">
                        <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", chip)}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-fg">{r.description}</p>
                          <p className="text-xs text-fg-subtle">{t(label)} · {t(CATEGORY_LABEL[r.category])} · {formatDay(r.date)}</p>
                        </div>
                        <Badge tone={r.points > 0 ? "success" : "warning"}>{r.points > 0 ? `+${r.points}` : r.points}</Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
