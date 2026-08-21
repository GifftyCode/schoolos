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
      <h1 className="font-display text-2xl text-navy-900">Admissions</h1>
      <p className="mt-1 text-sm text-navy-500">Review and manage prospective student applications.</p>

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
