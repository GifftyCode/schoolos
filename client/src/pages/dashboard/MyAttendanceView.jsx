import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { attendanceApi } from "../../api/attendanceApi";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { SubjectBreakdown } from "../../components/dashboard/SubjectBreakdown";
import { formatDay } from "@/lib/format";

export function SummaryCards({ summary }) {
  const t = useT();
  const cards = [
    { label: "Attendance rate", value: summary.rate !== null ? `${summary.rate}%` : "—" },
    { label: "Present", value: summary.present },
    { label: "Late", value: summary.late },
    { label: "Absent", value: summary.absent },
    { label: "Excused", value: summary.excused },
  ];
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {cards.map((c) => (
        <div key={c.label} className="rounded-card border border-line bg-surface shadow-soft p-4">
          <p className="text-xs uppercase tracking-wide text-fg-muted">{t(c.label)}</p>
          <p className="mt-1 font-display text-2xl text-fg">{c.value}</p>
        </div>
      ))}
    </div>
  );
}

export function RecordsTable({ records }) {
  const t = useT();
  if (records.length === 0) {
    return <p className="mt-6 text-sm text-fg-muted">{t("No attendance recorded in this period.")}</p>;
  }
  return (
    <div className="mt-6 overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      <table className="min-w-full divide-y divide-line text-sm">
        <thead className="bg-sunken/60">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Date")}</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Status")}</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("Remarks")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {records.map((r) => (
            <tr key={r._id}>
              <td className="px-4 py-3">{formatDay(r.date)}</td>
              <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
              <td className="px-4 py-3 text-fg-muted">{r.remarks || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MyAttendanceView() {
  const t = useT();
  const [data, setData] = useState(null);
  const [subjectData, setSubjectData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      attendanceApi.getMyHistory({}),
      attendanceApi.getMySubjectHistory({}),
    ])
      .then(([daily, subject]) => {
        setData(daily.data);
        setSubjectData(subject.data);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />;
  }
  if (!data) return <p className="text-sm text-fg-muted">{t("No attendance record found.")}</p>;

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("My Attendance")}</h1>
      <p className="mt-1 text-sm text-fg-muted">{t("Last 30 days.")}</p>
      <SummaryCards summary={data.summary} />
      <RecordsTable records={data.records} />
      <SubjectBreakdown data={subjectData} />
    </div>
  );
}
