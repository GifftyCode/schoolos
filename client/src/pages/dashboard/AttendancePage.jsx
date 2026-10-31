import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { Tabs } from "../../components/ui/Tabs";
import MarkAttendancePanel from "./MarkAttendancePanel";
import SubjectAttendancePanel from "./SubjectAttendancePanel";
import MyAttendanceView from "./MyAttendanceView";
import ChildrenAttendanceView from "./ChildrenAttendanceView";

const MARKER_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR,
];

export default function AttendancePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("daily");

  if (MARKER_ROLES.includes(user?.role)) {
    return (
      <div>
        <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Attendance</h1>
        <div className="mt-6">
          <Tabs
            tabs={[
              { label: "Daily Register", value: "daily" },
              { label: "By Subject", value: "subject" },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>
        <div className="mt-6">
          {tab === "daily" ? <MarkAttendancePanel /> : <SubjectAttendancePanel />}
        </div>
      </div>
    );
  }

  if (user?.role === ROLES.PARENT) return <ChildrenAttendanceView />;
  if (user?.role === ROLES.STUDENT) return <MyAttendanceView />;

  return null;
}
