import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { SelectField } from "@/components/ui/SelectField";
import { Alert } from "@/components/ui/Alert";
import { useAuth } from "@/context/AuthContext";
import { studentApi } from "@/api/studentApi";
import { ROLES } from "@/utils/roles";
import { BellSchedulePanel } from "@/features/timetable/BellSchedulePanel";
import { CoverPanel } from "@/features/timetable/CoverPanel";
import { ManagerTimetable } from "@/features/timetable/ManagerTimetable";
import { MyWeek } from "@/features/timetable/MyWeek";
import { RoomsPanel } from "@/features/timetable/RoomsPanel";

const MANAGERS: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

function ParentTimetable() {
  const [childId, setChildId] = useState("");
  const kids = useQuery({
    queryKey: ["students", "mine"],
    queryFn: async () => {
      const { data } = await studentApi.myChildren();
      return data.students as { _id: string; user: { firstName: string; lastName: string } }[];
    },
  });
  const active = childId || kids.data?.[0]?._id || "";
  if (kids.data && kids.data.length === 0) return <Alert type="info">No children are linked to your account yet.</Alert>;
  return (
    <div className="space-y-5">
      {(kids.data?.length ?? 0) > 1 && (
        <SelectField label="Child" className="max-w-xs" value={active} onChange={(e) => setChildId(e.target.value)}>
          {kids.data!.map((k) => <option key={k._id} value={k._id}>{k.user.firstName} {k.user.lastName}</option>)}
        </SelectField>
      )}
      <MyWeek key={active} scope={{ studentId: active }} perspective="class" caption="Your child's weekly timetable" enabled={Boolean(active)} />
    </div>
  );
}

function ManagerView() {
  const [tab, setTab] = useState("classes");
  return (
    <div className="space-y-6">
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { value: "classes", label: "Class timetables" },
          { value: "cover", label: "Cover" },
          { value: "bells", label: "Bell schedule" },
          { value: "rooms", label: "Rooms" },
        ]}
      />
      {tab === "classes" && <ManagerTimetable />}
      {tab === "cover" && <CoverPanel />}
      {tab === "bells" && <BellSchedulePanel />}
      {tab === "rooms" && <RoomsPanel />}
    </div>
  );
}

export default function TimetablePage() {
  const { user } = useAuth();
  const role = user?.role;
  const isManager = role ? MANAGERS.includes(role) : false;
  const description = isManager
    ? "Build class timetables, arrange cover and manage the school day."
    : role === ROLES.PARENT
      ? "Your child's week at a glance."
      : "Your week at a glance, with cover arrangements shown.";

  return (
    <>
      <PageHeader title="Timetable" description={description} />
      {isManager && <ManagerView />}
      {(role === ROLES.TEACHER || role === ROLES.FORM_TUTOR) && (
        <MyWeek scope={{ mine: true }} perspective="teacher" caption="Your weekly timetable" />
      )}
      {role === ROLES.STUDENT && <MyWeek scope={{ mine: true }} perspective="class" caption="Your weekly timetable" />}
      {role === ROLES.PARENT && <ParentTimetable />}
    </>
  );
}
