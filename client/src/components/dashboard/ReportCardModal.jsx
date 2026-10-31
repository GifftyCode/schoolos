import { useEffect, useState } from "react";
import { reportCardApi } from "../../api/reportCardApi";
import { settingsApi } from "../../api/settingsApi";
import { studentApi } from "../../api/studentApi";
import { classApi } from "../../api/classApi";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { SelectField } from "../ui/SelectField";
import { TextField } from "../ui/TextField";
import { Alert } from "../ui/Alert";

export function ReportCardModal({ studentId, onClose }) {
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [termId, setTermId] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [comments, setComments] = useState({ classTeacherComment: "", principalComment: "", conduct: "" });

  useEffect(() => {
    // Deliberately anchored to the STUDENT'S ACTUAL CLASS's academic year,
    // not just "whichever year is marked globally current" in Settings —
    // those can silently diverge (e.g. old test data, a class created
    // under a since-superseded year), and defaulting to the wrong year
    // means the report card queries for a term with zero matching
    // assessments and renders an empty "placeholder" even though real
    // scores exist under the correct term.
    async function loadDefaults() {
      const settingsRes = await settingsApi.get();
      const years = settingsRes.data.settings.academicYears;
      setAcademicYears(years);

      let targetYear = years.find((y) => y.isCurrent) || years[0];
      try {
        const studentRes = await studentApi.get(studentId);
        const classId = studentRes.data.student.class;
        if (classId) {
          const classRes = await classApi.get(classId);
          const classYear = years.find((y) => y._id === classRes.data.class.academicYearId);
          if (classYear) targetYear = classYear;
        }
      } catch {
        // Fall back to the global current year if the student/class lookup
        // fails for any reason — still better than nothing selected.
      }

      if (targetYear) {
        setAcademicYearId(targetYear._id);
        if (targetYear.terms.length > 0) setTermId(targetYear.terms[targetYear.terms.length - 1]._id);
      }
    }
    loadDefaults();
  }, [studentId]);

  const selectedYear = academicYears.find((y) => y._id === academicYearId);

  const load = () => {
    if (!academicYearId || !termId) return;
    setError("");
    reportCardApi.get(studentId, { academicYearId, termId })
      .then(({ data }) => {
        setData(data);
        setComments({
          classTeacherComment: data.classTeacherComment || "",
          principalComment: data.principalComment || "",
          conduct: data.conduct || "",
        });
      })
      .catch((err) => setError(err?.response?.data?.message || "Couldn't load report card"));
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [academicYearId, termId]);

  const saveComments = async () => {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await reportCardApi.update(studentId, { academicYearId, termId, ...comments });
      setMessage("Saved");
      load();
    } catch (err) {
      setError(err?.response?.data?.message || "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async () => {
    setError("");
    setSaving(true);
    try {
      await reportCardApi.publish(studentId, { academicYearId, termId, published: !data.published });
      load();
    } catch (err) {
      setError(err?.response?.data?.message || "Couldn't update publish status");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Report card" maxWidth="max-w-2xl">
      <div className="flex gap-3">
        <SelectField label="Academic year" value={academicYearId} onChange={(e) => { setAcademicYearId(e.target.value); setTermId(""); }} className="flex-1">
          {academicYears.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}
        </SelectField>
        <SelectField label="Term" value={termId} onChange={(e) => setTermId(e.target.value)} className="flex-1">
          <option value="">Select...</option>
          {selectedYear?.terms.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </SelectField>
      </div>

      {error && <div className="mt-3"><Alert type="error">{error}</Alert></div>}
      {message && <div className="mt-3"><Alert type="success">{message}</Alert></div>}

      {!data ? (
        <div className="mt-8 h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      ) : !data.published && !data.canEdit ? (
        <p className="mt-6 text-sm text-navy-500">
          This report card hasn't been published yet — check back once the school has finalized it.
        </p>
      ) : (
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-display text-lg text-navy-900">{data.student.name}</p>
              <p className="text-sm text-navy-500">{data.student.studentId} · {data.student.yearGroup} · {data.academicYearLabel}, {data.termLabel}</p>
            </div>
            {data.canEdit && (
              <Button variant={data.published ? "outline-solid" : "primary"} onClick={togglePublish} loading={saving}>
                {data.published ? "Unpublish" : "Publish"}
              </Button>
            )}
          </div>
          {!data.published && (
            <p className="mt-1 text-xs text-amber-600">Not yet published — only staff can see this preview.</p>
          )}

          <div className="mt-4 overflow-hidden rounded-lg border border-navy-100">
            <table className="min-w-full divide-y divide-navy-100 text-sm">
              <thead className="bg-navy-50/60">
                <tr>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Subject</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Average</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-navy-500">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {data.subjects.map((s) => (
                  <tr key={s.subjectId}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-navy-900">{s.name} <span className="font-normal text-navy-400">({s.code})</span></p>
                      <p className="text-xs text-navy-400">
                        {s.assessments.map((a) => `${a.name}: ${a.score !== null ? `${a.score}/${a.maxScore}` : "—"}`).join(" · ")}
                      </p>
                    </td>
                    <td className="px-3 py-2">{s.average !== null ? `${s.average}%` : "—"}</td>
                    <td className="px-3 py-2">{s.grade ? `${s.grade.grade}${s.grade.remark ? ` (${s.grade.remark})` : ""}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-navy-50/60 font-medium">
                <tr>
                  <td className="px-3 py-2">Overall</td>
                  <td className="px-3 py-2">{data.overallAverage !== null ? `${data.overallAverage}%` : "—"}</td>
                  <td className="px-3 py-2">{data.overallGrade ? `${data.overallGrade.grade}${data.overallGrade.remark ? ` (${data.overallGrade.remark})` : ""}` : "—"}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: "Attendance rate", value: data.attendance.rate !== null ? `${data.attendance.rate}%` : "—" },
              { label: "Present", value: data.attendance.present },
              { label: "Late", value: data.attendance.late },
              { label: "Absent", value: data.attendance.absent },
              { label: "Excused", value: data.attendance.excused },
            ].map((c) => (
              <div key={c.label} className="rounded-lg border border-navy-100 bg-white p-3">
                <p className="text-xs uppercase tracking-wide text-navy-500">{c.label}</p>
                <p className="mt-1 font-display text-lg text-navy-900">{c.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 space-y-3">
            {data.canEdit ? (
              <>
                <TextField label="Conduct" value={comments.conduct} onChange={(e) => setComments((c) => ({ ...c, conduct: e.target.value }))} />
                <TextField label="Class teacher's comment" value={comments.classTeacherComment} onChange={(e) => setComments((c) => ({ ...c, classTeacherComment: e.target.value }))} />
                <TextField label="Principal's comment" value={comments.principalComment} onChange={(e) => setComments((c) => ({ ...c, principalComment: e.target.value }))} />
                <Button variant="outline" onClick={saveComments} loading={saving}>Save comments</Button>
              </>
            ) : (
              <>
                {data.conduct && <p className="text-sm"><span className="text-navy-500">Conduct:</span> {data.conduct}</p>}
                {data.classTeacherComment && <p className="text-sm"><span className="text-navy-500">Class teacher:</span> {data.classTeacherComment}</p>}
                {data.principalComment && <p className="text-sm"><span className="text-navy-500">Principal:</span> {data.principalComment}</p>}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
