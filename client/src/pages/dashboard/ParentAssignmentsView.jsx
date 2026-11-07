import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { studentApi } from "../../api/studentApi";
import { assignmentApi } from "../../api/assignmentApi";
import { Tabs } from "../../components/ui/Tabs";
import { DataTable } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { formatDay } from "@/lib/format";

export default function ParentAssignmentsView() {
  const t = useT();
  const [children, setChildren] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    studentApi.myChildren().then(({ data }) => {
      setChildren(data.students);
      if (data.students.length > 0) setActiveId(data.students[0]._id);
      else setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setLoading(true);
    assignmentApi.list({ studentId: activeId }).then(({ data }) => setRows(data.items)).finally(() => setLoading(false));
  }, [activeId]);

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Assignments")}</h1>
      <p className="mt-1 text-sm text-fg-muted">{t("Homework and coursework status.")}</p>

      {children.length === 0 ? (
        <p className="mt-6 text-sm text-fg-muted">{t("No children linked to your account yet.")}</p>
      ) : (
        <>
          {children.length > 1 && (
            <div className="mt-6">
              <Tabs
                tabs={children.map((c) => ({ label: `${c.user.firstName} ${c.user.lastName}`, value: c._id }))}
                active={activeId}
                onChange={setActiveId}
              />
            </div>
          )}
          <div className="mt-4">
            <DataTable
              loading={loading}
              rows={rows}
              emptyMessage="No assignments yet."
              columns={[
                { key: "title", header: "Title" },
                { key: "subject", header: "Subject", render: (r) => r.subject.name },
                { key: "dueDate", header: "Due", render: (r) => formatDay(r.dueDate) },
                { key: "status", header: "Status", render: (r) => (
                  <span className="flex items-center gap-2">
                    <StatusBadge status={r.mySubmission.status} />
                    {r.mySubmission.score !== null && r.mySubmission.score !== undefined && (
                      <span className="text-xs text-fg-muted">{r.mySubmission.score}/{r.maxScore}</span>
                    )}
                  </span>
                ) },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
