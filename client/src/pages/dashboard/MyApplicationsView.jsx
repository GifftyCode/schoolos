import { useEffect, useState, useCallback } from "react";
import { Plus } from "lucide-react";
import { admissionsApi } from "../../api/admissionsApi";
import { DataTable } from "../../components/ui/DataTable";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { ApplicationFormModal } from "../../components/dashboard/ApplicationFormModal";
import { ApplicationDetailModal } from "../../components/dashboard/ApplicationDetailModal";
import { formatDay } from "@/lib/format";

export default function MyApplicationsView() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingApp, setEditingApp] = useState(null); // application object, for edit mode
  const [viewingId, setViewingId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    admissionsApi.list({}).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Admissions</h1>
          <p className="mt-1 text-sm text-fg-muted">Applications for your children.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New application
        </Button>
      </div>

      <div className="mt-6">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No applications yet — start one above."
          columns={[
            { key: "name", header: "Student", render: (r) => (
              <button onClick={() => setViewingId(r._id)} className="font-medium text-fg hover:underline">
                {r.studentFirstName} {r.studentLastName}
              </button>
            ) },
            { key: "yearGroup", header: "Year group", render: (r) => r.yearGroupApplyingFor },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "updated", header: "Last updated", render: (r) => formatDay(r.updatedAt) },
          ]}
        />
      </div>

      {createOpen && (
        <ApplicationFormModal
          onClose={() => setCreateOpen(false)}
          onSaved={() => { setCreateOpen(false); load(); }}
        />
      )}

      {editingApp && (
        <ApplicationFormModal
          existingApplication={editingApp}
          onClose={() => setEditingApp(null)}
          onSaved={() => { setEditingApp(null); load(); }}
        />
      )}

      {viewingId && !editingApp && (
        <ApplicationDetailModal
          applicationId={viewingId}
          onClose={() => { setViewingId(null); load(); }}
          onEdit={() => {
            const app = rows.find((r) => r._id === viewingId);
            setEditingApp(app);
            setViewingId(null);
          }}
        />
      )}
    </div>
  );
}
