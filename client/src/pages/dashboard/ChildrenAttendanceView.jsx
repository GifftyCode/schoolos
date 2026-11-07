import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { studentApi } from "../../api/studentApi";
import { attendanceApi } from "../../api/attendanceApi";
import { Tabs } from "../../components/ui/Tabs";
import { SummaryCards, RecordsTable } from "./MyAttendanceView";
import { SubjectBreakdown } from "../../components/dashboard/SubjectBreakdown";

export default function ChildrenAttendanceView() {
  const t = useT();
  const [children, setChildren] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [data, setData] = useState(null);
  const [subjectData, setSubjectData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    studentApi.myChildren()
      .then(({ data }) => {
        setChildren(data.students);
        if (data.students.length > 0) setActiveId(data.students[0]._id);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setData(null);
    setSubjectData(null);
    Promise.all([
      attendanceApi.getStudentHistory(activeId, {}),
      attendanceApi.getStudentSubjectHistory(activeId, {}),
    ]).then(([daily, subject]) => {
      setData(daily.data);
      setSubjectData(subject.data);
    });
  }, [activeId]);

  if (loading) {
    return <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />;
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Attendance")}</h1>
      <p className="mt-1 text-sm text-fg-muted">{t("Last 30 days.")}</p>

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
          {data ? (
            <>
              <SummaryCards summary={data.summary} />
              <RecordsTable records={data.records} />
              <SubjectBreakdown data={subjectData} />
            </>
          ) : (
            <div className="mt-8 h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-navy-900" />
          )}
        </>
      )}
    </div>
  );
}
