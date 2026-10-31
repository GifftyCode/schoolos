import { useEffect, useState } from "react";
import { classApi } from "../../api/classApi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import { SelectField } from "../../components/ui/SelectField";
import { DataTable } from "../../components/ui/DataTable";
import { Button } from "../../components/ui/Button";
import { ReportCardModal } from "../../components/dashboard/ReportCardModal";

export default function ClassReportCardsPanel() {
  const { user } = useAuth();
  const isLeadership = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL].includes(user?.role);

  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState("");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewingId, setViewingId] = useState(null);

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
