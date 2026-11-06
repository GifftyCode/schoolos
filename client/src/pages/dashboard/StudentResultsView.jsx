import { useT } from "../../lib/i18n";
import { useEffect, useState } from "react";
import { assessmentApi } from "../../api/assessmentApi";
import { settingsApi } from "../../api/settingsApi";
import { DataTable } from "../../components/ui/DataTable";
import { SelectField } from "../../components/ui/SelectField";
import { Button } from "../../components/ui/Button";
import { ReportCardModal } from "../../components/dashboard/ReportCardModal";
import { TranscriptButton } from "@/features/exams/TranscriptButton";

export default function StudentResultsView() {
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [termId, setTermId] = useState("");
  const t = useT();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportCardOpen, setReportCardOpen] = useState(false);
  const [studentId, setStudentId] = useState(null);

  useEffect(() => {
    settingsApi.get().then(({ data }) => {
      setAcademicYears(data.settings.academicYears);
      const current = data.settings.academicYears.find((y) => y.isCurrent) || data.settings.academicYears[0];
      if (current) setAcademicYearId(current._id);
    });
  }, []);

  const selectedYear = academicYears.find((y) => y._id === academicYearId);

  useEffect(() => {
    setLoading(true);
    assessmentApi.myResults({ academicYearId: academicYearId || undefined, termId: termId || undefined })
      .then(({ data }) => { setRows(data.items); setStudentId(data.student.id); })
      .finally(() => setLoading(false));
  }, [academicYearId, termId]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{t("Results")}</h1>
          <p className="mt-1 text-sm text-fg-muted">{t("Your assessment scores and grades.")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {studentId && <TranscriptButton studentId={studentId} />}
          <Button variant="outline" onClick={() => setReportCardOpen(true)}>View report card</Button>
        </div>
      </div>

      <div className="mt-6 flex gap-3">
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

      {reportCardOpen && studentId && (
        <ReportCardModal studentId={studentId} onClose={() => setReportCardOpen(false)} />
      )}
    </div>
  );
}
