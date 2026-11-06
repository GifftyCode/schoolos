import { useT } from "../../lib/i18n";
import { useEffect, useState } from "react";
import { studentApi } from "../../api/studentApi";
import { assessmentApi } from "../../api/assessmentApi";
import { settingsApi } from "../../api/settingsApi";
import { Tabs } from "../../components/ui/Tabs";
import { DataTable } from "../../components/ui/DataTable";
import { SelectField } from "../../components/ui/SelectField";
import { Button } from "../../components/ui/Button";
import { ReportCardModal } from "../../components/dashboard/ReportCardModal";
import { TranscriptButton } from "@/features/exams/TranscriptButton";

export default function ParentResultsView() {
  const t = useT();
  const [children, setChildren] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [termId, setTermId] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportCardOpen, setReportCardOpen] = useState(false);

  useEffect(() => {
    studentApi.myChildren().then(({ data }) => {
      setChildren(data.students);
      if (data.students.length > 0) setActiveId(data.students[0]._id);
      else setLoading(false);
    });
    settingsApi.get().then(({ data }) => {
      setAcademicYears(data.settings.academicYears);
      const current = data.settings.academicYears.find((y) => y.isCurrent) || data.settings.academicYears[0];
      if (current) setAcademicYearId(current._id);
    });
  }, []);

  const selectedYear = academicYears.find((y) => y._id === academicYearId);

  useEffect(() => {
    if (!activeId) return;
    setLoading(true);
    assessmentApi.studentResults(activeId, { academicYearId: academicYearId || undefined, termId: termId || undefined })
      .then(({ data }) => setRows(data.items))
      .finally(() => setLoading(false));
  }, [activeId, academicYearId, termId]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Results")}</h1>
          <p className="mt-1 text-sm text-fg-muted">{t("Assessment scores and grades.")}</p>
        </div>
        {activeId && (
          <div className="flex flex-wrap gap-2">
            <TranscriptButton studentId={activeId} />
            <Button variant="outline" onClick={() => setReportCardOpen(true)}>View report card</Button>
          </div>
        )}
      </div>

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

          <div className="mt-4 flex gap-3">
            <SelectField label="Academic year" value={academicYearId} onChange={(e) => { setAcademicYearId(e.target.value); setTermId(""); }} className="w-56">
              {academicYears.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}
            </SelectField>
            <SelectField label="Term" value={termId} onChange={(e) => setTermId(e.target.value)} className="w-56">
              <option value="">All terms</option>
              {selectedYear?.terms.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </SelectField>
          </div>

          <div className="mt-4">
            <DataTable
              loading={loading}
              rows={rows}
              emptyMessage="No results recorded yet."
              columns={[
                { key: "name", header: "Assessment", render: (r) => r.name },
                { key: "subject", header: "Subject", render: (r) => r.subject.name },
                { key: "term", header: "Term", render: (r) => r.termLabel },
                { key: "score", header: "Score", render: (r) => `${r.score}/${r.maxScore}` },
                { key: "percentage", header: "%", render: (r) => `${r.percentage}%` },
                { key: "grade", header: "Grade", render: (r) => r.grade ? r.grade.grade : "—" },
              ]}
            />
          </div>
        </>
      )}

      {reportCardOpen && activeId && (
        <ReportCardModal studentId={activeId} onClose={() => setReportCardOpen(false)} />
      )}
    </div>
  );
}
