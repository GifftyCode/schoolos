import { useEffect, useState } from "react";
import { admissionsApi } from "../../api/admissionsApi";
import { DataTable } from "../../components/ui/DataTable";
import { ApplicationDetailModal } from "../../components/dashboard/ApplicationDetailModal";

export default function AdmissionsSchedule() {
  const [interviews, setInterviews] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingId, setViewingId] = useState(null);

  const load = () => {
    setLoading(true);
    Promise.all([
      admissionsApi.getSchedule("interview", true),
      admissionsApi.getSchedule("assessment", true),
    ])
      .then(([i, a]) => {
        setInterviews(i.data.items);
        setAssessments(a.data.items);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const rowClick = (r) => setViewingId(r._id);

  return (
    <div>
      <p className="text-sm text-navy-500">
        Every scheduled interview and entrance assessment that hasn't been marked
        completed yet, across all applications — so nothing gets missed.
      </p>

      <div className="mt-6">
        <h2 className="font-display text-lg text-navy-900">Interviews</h2>
        <div className="mt-3">
          <DataTable
            loading={loading}
            rows={interviews}
            emptyMessage="No upcoming interviews scheduled."
            columns={[
              { key: "student", header: "Student", render: (r) => (
                <button onClick={() => rowClick(r)} className="font-medium text-navy-900 hover:underline">
                  {r.studentFirstName} {r.studentLastName}
                </button>
              ) },
              { key: "when", header: "When", render: (r) => new Date(r.interview.scheduledAt).toLocaleString() },
              { key: "location", header: "Location", render: (r) => r.interview.location || "—" },
              { key: "applicant", header: "Applicant contact", render: (r) => `${r.applicant.firstName} ${r.applicant.lastName} · ${r.applicant.email}` },
              { key: "yearGroup", header: "Year group", render: (r) => r.yearGroupApplyingFor },
            ]}
          />
        </div>
      </div>

      <div className="mt-8">
        <h2 className="font-display text-lg text-navy-900">Entrance assessments</h2>
        <div className="mt-3">
          <DataTable
            loading={loading}
            rows={assessments}
            emptyMessage="No upcoming assessments scheduled."
            columns={[
              { key: "student", header: "Student", render: (r) => (
                <button onClick={() => rowClick(r)} className="font-medium text-navy-900 hover:underline">
                  {r.studentFirstName} {r.studentLastName}
                </button>
              ) },
              { key: "when", header: "When", render: (r) => r.assessment.scheduledAt ? new Date(r.assessment.scheduledAt).toLocaleString() : "Not yet set" },
              { key: "passMark", header: "Pass mark", render: (r) => r.assessment.passMark ?? "—" },
              { key: "applicant", header: "Applicant contact", render: (r) => `${r.applicant.firstName} ${r.applicant.lastName} · ${r.applicant.email}` },
              { key: "yearGroup", header: "Year group", render: (r) => r.yearGroupApplyingFor },
            ]}
          />
        </div>
      </div>

      {viewingId && (
        <ApplicationDetailModal applicationId={viewingId} onClose={() => { setViewingId(null); load(); }} />
      )}
    </div>
  );
}
