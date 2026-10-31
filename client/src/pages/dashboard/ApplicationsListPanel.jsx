import { useEffect, useState, useCallback } from "react";
import { admissionsApi } from "../../api/admissionsApi";
import { DataTable } from "../../components/ui/DataTable";
import { TextField } from "../../components/ui/TextField";
import { SelectField } from "../../components/ui/SelectField";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { ApplicationDetailModal } from "../../components/dashboard/ApplicationDetailModal";
import { formatDay } from "@/lib/format";

const STATUS_OPTIONS = [
  ["", "All statuses"], ["submitted", "Submitted"], ["under_review", "Under review"],
  ["documents_required", "Documents required"], ["interview_scheduled", "Interview scheduled"],
  ["assessment_scheduled", "Assessment scheduled"], ["accepted", "Accepted"],
  ["waitlisted", "Waitlisted"], ["rejected", "Rejected"], ["withdrawn", "Withdrawn"], ["enrolled", "Enrolled"],
];

export default function ApplicationsListPanel({ summary }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [viewingId, setViewingId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    admissionsApi.list({ status: status || undefined, search: search || undefined })
      .then(({ data }) => setRows(data.items))
      .finally(() => setLoading(false));
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const cards = summary && [
    { label: "Total applications", value: summary.total },
    { label: "Awaiting review", value: summary.submitted + summary.documentsRequired },
    { label: "Interviews scheduled", value: summary.interviewScheduled },
    { label: "Assessments scheduled", value: summary.assessmentScheduled },
    { label: "Accepted", value: summary.accepted },
    { label: "Enrolled", value: summary.enrolled },
  ];

  return (
    <div>
      {cards && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map((c) => (
            <div key={c.label} className="rounded-card border border-line bg-surface shadow-soft p-4">
              <p className="text-xs uppercase tracking-wide text-fg-muted">{c.label}</p>
              <p className="mt-1 font-display text-2xl text-fg">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <TextField label="Search" placeholder="Student name..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-56">
          {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
      </div>

      <div className="mt-4">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No applications match this filter."
          columns={[
            { key: "name", header: "Student", render: (r) => (
              <button onClick={() => setViewingId(r._id)} className="font-medium text-fg hover:underline">
                {r.studentFirstName} {r.studentLastName}
              </button>
            ) },
            { key: "applicant", header: "Applicant", render: (r) => `${r.applicant.firstName} ${r.applicant.lastName}` },
            { key: "yearGroup", header: "Year group", render: (r) => r.yearGroupApplyingFor },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "fee", header: "Fee", render: (r) => <StatusBadge status={r.applicationFee.status} /> },
            { key: "updated", header: "Last updated", render: (r) => formatDay(r.updatedAt) },
          ]}
        />
      </div>

      {viewingId && (
        <ApplicationDetailModal applicationId={viewingId} onClose={() => { setViewingId(null); load(); }} />
      )}
    </div>
  );
}
