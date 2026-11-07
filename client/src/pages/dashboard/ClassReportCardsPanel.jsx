import { useEffect, useState } from "react";
import { classApi } from "../../api/classApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { SelectField } from "../../components/ui/SelectField";
import { DataTable } from "../../components/ui/DataTable";
import { Button } from "../../components/ui/Button";
import { ReportCardModal } from "../../components/dashboard/ReportCardModal";
import { reportCardApi } from "../../api/reportCardApi";
import { settingsApi } from "../../api/settingsApi";
import { SignatureModal, useMySignature } from "@/features/signature/SignatureModal";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useT } from "@/lib/i18n";

export default function ClassReportCardsPanel() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState("");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewingId, setViewingId] = useState(null);
  const t = useT();
  const [years, setYears] = useState([]);
  const [termId, setTermId] = useState("");
  const [sigOpen, setSigOpen] = useState(false);
  const [signing, setSigning] = useState(false);
  const signAs = [ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role) ? "principal" : [ROLES.TEACHER, ROLES.FORM_TUTOR].includes(user?.role) ? "classTeacher" : null;
  const mySig = useMySignature(Boolean(signAs));
  const year = years.find((y) => y.isCurrent) || years[0];

  useEffect(() => {
    settingsApi.get().then(({ data }) => {
      setYears(data.settings.academicYears);
      const cur = data.settings.academicYears.find((y) => y.isCurrent) || data.settings.academicYears[0];
      if (cur?.terms?.length) setTermId(cur.terms[cur.terms.length - 1]._id);
    });
  }, []);

  const signAll = async () => {
    if (!classId || !termId || !year) return;
    if (!window.confirm(t("Sign every report card in this class that has approved results?"))) return;
    setSigning(true);
    try {
      const { data } = await reportCardApi.signClass({ classId, academicYearId: year._id, termId, as: signAs });
      toast.success(t(data.skipped.length ? "Signed {n} report cards. {k} skipped (no approved results yet)." : "Signed {n} report cards.", { n: data.signed, k: data.skipped.length }));
    } catch (err) { toast.error(getErrorMessage(err)); } finally { setSigning(false); }
  };

  useEffect(() => {
    // Deliberately "classTeacher", not "true" — report cards are a
    // class-teacher-or-leadership artifact, same reasoning as the daily
    // attendance register (see server/utils/studentAccess.js). A subject
    // teacher who isn't also the class teacher has no report cards to
    // manage here — that's intentional, not a bug.
    classApi.list(isLeadership ? {} : { mine: "classTeacher" }).then(({ data }) => setClasses(data.items));
  }, [isLeadership]);

  useEffect(() => {
    if (!classId) { setStudents([]); return; }
    setLoading(true);
    classApi.getStudents(classId).then(({ data }) => setStudents(data.students)).finally(() => setLoading(false));
  }, [classId]);

  return (
    <div>
      <p className="text-sm text-fg-muted">
        {isLeadership
          ? "View or manage any class's report cards."
          : "Report cards for classes you're the class teacher for — publishing and comments belong to the class teacher, not individual subject teachers."}
      </p>

      <div className="mt-4">
        <SelectField label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} className="w-64">
          <option value="">Select a class...</option>
          {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </SelectField>
      </div>

      {signAs && classId && year && (
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-card border border-line p-4">
          <SelectField label="Term" value={termId} onChange={(e) => setTermId(e.target.value)} className="w-48">
            {year.terms.map((tm) => <option key={tm._id} value={tm._id}>{tm.name}</option>)}
          </SelectField>
          {mySig.data?.has
            ? <Button onClick={signAll} loading={signing}>{t(signAs === "principal" ? "Sign all as principal" : "Sign all as class teacher")}</Button>
            : <Button variant="secondary" onClick={() => setSigOpen(true)}>{t("Add my signature first")}</Button>}
          {mySig.data?.has && <Button variant="ghost" onClick={() => setSigOpen(true)}>{t("My signature")}</Button>}
        </div>
      )}
      <SignatureModal open={sigOpen} onClose={() => setSigOpen(false)} />

      {!classId ? (
        <p className="mt-8 text-sm text-fg-muted">
          {classes.length === 0
            ? "You're not the class teacher for any class yet."
            : "Select a class to see its students."}
        </p>
      ) : (
        <div className="mt-4">
          <DataTable
            loading={loading}
            rows={students}
            emptyMessage="This class has no active students yet."
            columns={[
              { key: "name", header: "Student", render: (r) => `${r.user.firstName} ${r.user.lastName}` },
              { key: "code", header: "Student ID", render: (r) => r.studentId },
              { key: "action", header: "", render: (r) => (
                <Button variant="ghost" onClick={() => setViewingId(r._id)}>View report card</Button>
              ) },
            ]}
          />
        </div>
      )}

      {viewingId && (
        <ReportCardModal studentId={viewingId} onClose={() => setViewingId(null)} />
      )}
    </div>
  );
}
