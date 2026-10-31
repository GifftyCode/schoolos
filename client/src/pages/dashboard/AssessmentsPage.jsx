import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { Tabs } from "../../components/ui/Tabs";
import TeacherAssessmentsView from "./TeacherAssessmentsView";
import ClassReportCardsPanel from "./ClassReportCardsPanel";
import StudentResultsView from "./StudentResultsView";
import ParentResultsView from "./ParentResultsView";

const MARKER_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR,
];

export default function AssessmentsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("assessments");

  if (MARKER_ROLES.includes(user?.role)) {
    return (
      <div>
        <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Results</h1>
        <div className="mt-6">
          <Tabs
            tabs={[
              { label: "Assessments", value: "assessments" },
              { label: "Report Cards", value: "reportcards" },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>
        <div className="mt-6">
          {tab === "assessments" ? <TeacherAssessmentsView /> : <ClassReportCardsPanel />}
        </div>
      </div>
    );
  }

  if (user?.role === ROLES.PARENT) return <ParentResultsView />;
  if (user?.role === ROLES.STUDENT) return <StudentResultsView />;

  return null;
}
