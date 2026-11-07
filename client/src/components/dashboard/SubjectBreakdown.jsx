import { useRichT, useT } from "@/lib/i18n";
import { AlertTriangle } from "lucide-react";
import { formatDay } from "@/lib/format";

export function SubjectBreakdown({ data }) {
  const t = useT();
  const rich = useRichT();
  if (!data) return null;
  const { subjectBreakdown, discrepancies } = data;

  return (
    <div className="mt-8">
      <h2 className="font-display text-lg text-fg">{t("By subject")}</h2>
      <p className="mt-1 text-sm text-fg-muted">
        {t("Attendance per subject, separate from the daily register — this is what catches a student who's marked present for the day but skipped a specific class.")}
      </p>

      {discrepancies.length > 0 && (
        <div className="mt-4 space-y-2">
          {discrepancies.map((d) => (
            <div
              key={d.date}
              className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-sm text-warning"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {rich("{date}: present on the daily register, but marked absent from {subjects}.", { date: <strong>{formatDay(d.date)}</strong>, subjects: d.missedSubjects.map((s) => (s.period ? `${s.name} (${s.period}, ${s.startTime})` : s.name)).join(", ") })}
              </span>
            </div>
          ))}
        </div>
      )}

      {subjectBreakdown.length === 0 ? (
        <p className="mt-4 text-sm text-fg-muted">{t("No subject attendance recorded in this period yet.")}</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-soft">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-sunken/60">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Subject")}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Rate")}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Present")}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Late")}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Absent")}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Excused")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {subjectBreakdown.map((s) => (
                <tr key={s.subjectId}>
                  <td className="px-4 py-3 font-medium text-fg">{s.name} <span className="font-normal text-fg-subtle">({s.code})</span></td>
                  <td className="px-4 py-3">{s.rate !== null ? `${s.rate}%` : "—"}</td>
                  <td className="px-4 py-3">{s.present}</td>
                  <td className="px-4 py-3">{s.late}</td>
                  <td className="px-4 py-3">{s.absent}</td>
                  <td className="px-4 py-3">{s.excused}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
