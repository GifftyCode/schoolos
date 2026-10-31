import { useEffect, useState } from "react";
import { admissionsApi } from "../../api/admissionsApi";
import { Tabs } from "../../components/ui/Tabs";
import ApplicationsListPanel from "./ApplicationsListPanel";
import AdmissionsSchedule from "./AdmissionsSchedule";

export default function AdmissionsDashboard() {
  const [tab, setTab] = useState("applications");
  const [summary, setSummary] = useState(null);

  useEffect(() => { admissionsApi.summary().then(({ data }) => setSummary(data)); }, []);

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Admissions</h1>
      <p className="mt-1 text-sm text-fg-muted">Review and manage prospective student applications.</p>

      <div className="mt-6">
        <Tabs
          tabs={[
            { label: "Applications", value: "applications" },
            { label: "Interview & assessment schedule", value: "schedule" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div className="mt-6">
        {tab === "applications" ? (
          <ApplicationsListPanel summary={summary} />
        ) : (
          <AdmissionsSchedule />
        )}
      </div>
    </div>
  );
}
