import { useState } from "react";
import { Tabs } from "../../components/ui/Tabs";
import ClassesPanel from "./ClassesPanel";
import SubjectsPanel from "./SubjectsPanel";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";

export default function AcademicsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("classes");
  const canManage = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">Academics</h1>
      <p className="mt-1 text-sm text-fg-muted">Classes and subjects for the current academic year.</p>

      <div className="mt-6">
        <Tabs
          tabs={[{ label: "Classes", value: "classes" }, { label: "Subjects", value: "subjects" }]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {tab === "classes" ? <ClassesPanel canManage={canManage} /> : <SubjectsPanel canManage={canManage} />}
    </div>
  );
}
