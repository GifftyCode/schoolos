import { Award } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatCurrency } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { describeAward } from "./Scholarships";
import { useStudentScholarships } from "./hooks";

/** On a parent's Fees page: the scholarships their child holds, and what they have taken off. Renders nothing if there are none. */
export function ChildScholarships({ studentId }: { studentId: string }) {
  const t = useT();
  const { data } = useStudentScholarships(studentId);
  const live = data?.filter((s) => s.status !== "ended") ?? [];
  if (live.length === 0) return null;
  return (
    <section aria-labelledby="sch-h" className="mt-6 rounded-card border border-line bg-surface p-4 shadow-soft">
      <h2 id="sch-h" className="flex items-center gap-2 font-display text-lg font-medium text-fg"><Award className="h-5 w-5 text-accent-strong" aria-hidden="true" /> {t("Scholarships")}</h2>
      <ul className="mt-3 divide-y divide-line">
        {live.map((s) => (
          <li key={s._id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm">
            <div>
              <p className="font-medium text-fg">{s.name} <span className="text-fg-muted">· {describeAward(s)} {t("off")} · {s.academicYearLabel}</span></p>
              {s.conditions && <p className="text-xs text-fg-subtle">{s.conditions}</p>}
            </div>
            <div className="text-right">
              <p className="tabular-nums text-fg">{t("Taken off so far")}: {formatCurrency(s.totalApplied)}</p>
              {s.status === "suspended" && <Badge tone="warning">{t("paused")}</Badge>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
