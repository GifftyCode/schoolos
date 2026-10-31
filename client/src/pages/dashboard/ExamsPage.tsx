import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/api/axios";
import { ROLES } from "@/utils/roles";
import { ExamTimetable } from "@/features/exams/ExamTimetable";
import { ModerationQueue } from "@/features/exams/ModerationQueue";

const MANAGERS: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

export default function ExamsPage() {
  const { user } = useAuth();
  const canManage = user ? MANAGERS.includes(user.role) : false;
  const [tab, setTab] = useState("timetable");
  const waiting = useQuery({
    queryKey: ["exams", "moderation-count"],
    enabled: canManage,
    queryFn: async () => (await api.get("/assessments", { params: { status: "submitted", limit: 1 } })).data.data.pagination.total as number,
  });

  const description = canManage
    ? "Schedule exams, assign invigilators, and approve results before families see them."
    : user?.role === ROLES.PARENT || user?.role === ROLES.STUDENT
      ? "When and where exams are held."
      : "Exams for your classes, and the sittings you invigilate.";

  return (
    <>
      <PageHeader title="Exams" description={description} />
      {canManage ? (
        <div className="space-y-6">
          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              { value: "timetable", label: "Exam timetable" },
              { value: "moderation", label: waiting.data ? `Moderation (${waiting.data})` : "Moderation" },
            ]}
          />
          {tab === "timetable" ? <ExamTimetable canManage /> : <ModerationQueue />}
        </div>
      ) : (
        <ExamTimetable canManage={false} />
      )}
    </>
  );
}
