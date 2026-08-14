import { useEffect, useState } from "react";
import { X, Plus, Trash2, UserPlus } from "lucide-react";
import { classApi } from "../../api/classApi";
import { staffApi } from "../../api/staffApi";
import { studentApi } from "../../api/studentApi";
import { subjectApi } from "../../api/subjectApi";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/Button";
import { SelectField } from "../../components/ui/SelectField";
import { TextField } from "../../components/ui/TextField";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

export function ClassDetailModal({ classId, onClose, canManage }) {
  const [classDoc, setClassDoc] = useState(null);
  const [students, setStudents] = useState([]);
  const [allStaff, setAllStaff] = useState([]);
  const [allSubjects, setAllSubjects] = useState([]);
  const [error, setError] = useState("");

  const [teacherPick, setTeacherPick] = useState("");
  const [subjectPick, setSubjectPick] = useState({ subjectId: "", teacherId: "" });
  const [studentSearch, setStudentSearch] = useState("");
  const [studentResults, setStudentResults] = useState([]);

  const load = async () => {
    const [c, s, staff, subjects] = await Promise.all([
      classApi.get(classId),
      classApi.getStudents(classId),
      staffApi.list({ limit: 100 }),
      subjectApi.list({}),
    ]);
    setClassDoc(c.data.class);
    setStudents(s.data.students);
    setAllStaff(staff.data.items);
    setAllSubjects(subjects.data.items);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [classId]);

  const runAction = async (fn) => {
    setError("");
    try {
      await fn();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onSetTeacher = () => {
    if (!teacherPick) return;
    runAction(() => classApi.setTeacher(classId, teacherPick));
  };

  const onAddSubject = () => {
    if (!subjectPick.subjectId) return;
    runAction(() =>
      classApi.addSubject(classId, {
        subjectId: subjectPick.subjectId,
        teacherId: subjectPick.teacherId || undefined,
      })
    ).then(() => setSubjectPick({ subjectId: "", teacherId: "" }));
  };

  const onRemoveSubject = (subjectId) =>
    runAction(() => classApi.removeSubject(classId, subjectId));

  const onSearchStudents = async (e) => {
    e.preventDefault();
    if (!studentSearch.trim()) return setStudentResults([]);
    const { data } = await studentApi.list({ search: studentSearch, status: "active" });
    // Only offer students not already assigned to a class.
    setStudentResults(data.items.filter((s) => !s.class));
  };

  const onAddStudent = (studentId) =>
    runAction(() => classApi.addStudent(classId, studentId)).then(() => setStudentResults([]));

  const onRemoveStudent = (studentId) =>
    runAction(() => classApi.removeStudent(classId, studentId));

  if (!classDoc) {
    return (
      <Modal open onClose={onClose} title="Loading…" maxWidth="max-w-2xl">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-300 border-t-navy-900" />
      </Modal>
    );
  }

  const assignedSubjectIds = new Set(classDoc.subjects.map((s) => s.subject._id));
  const availableSubjects = allSubjects.filter((s) => !assignedSubjectIds.has(s._id));

  return (
    <Modal open onClose={onClose} title={`${classDoc.name} · ${classDoc.academicYearLabel}`} maxWidth="max-w-2xl">
      <Alert type="error">{error}</Alert>

      {/* Class teacher */}
      <section className="mt-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">Class teacher</h3>
        <p className="mt-1.5 text-sm text-charcoal">
          {classDoc.classTeacher
            ? `${classDoc.classTeacher.user.firstName} ${classDoc.classTeacher.user.lastName}`
            : "Not assigned yet"}
        </p>
        {canManage && (
          <div className="mt-2 flex gap-2">
            <SelectField
              label=""
              value={teacherPick}
              onChange={(e) => setTeacherPick(e.target.value)}
              className="flex-1"
            >
              <option value="">Select staff...</option>
              {allStaff.map((s) => (
                <option key={s._id} value={s._id}>{s.user.firstName} {s.user.lastName}</option>
              ))}
            </SelectField>
            <Button variant="outline" onClick={onSetTeacher} className="self-end">Assign</Button>
          </div>
        )}
      </section>

      {/* Subjects */}
      <section className="mt-6 border-t border-navy-100 pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">Subjects</h3>
        {classDoc.subjects.length === 0 ? (
          <p className="mt-1.5 text-sm text-navy-500">No subjects assigned yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-navy-100">
            {classDoc.subjects.map((s) => (
              <li key={s.subject._id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  <span className="font-medium text-navy-900">{s.subject.name}</span>{" "}
                  <span className="text-navy-400">({s.subject.code})</span>
                  {s.teacher && (
                    <span className="text-navy-500"> — {s.teacher.user.firstName} {s.teacher.user.lastName}</span>
                  )}
                </span>
                {canManage && (
                  <button onClick={() => onRemoveSubject(s.subject._id)} className="text-navy-400 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canManage && availableSubjects.length > 0 && (
          <div className="mt-3 flex gap-2">
            <SelectField
              label=""
              value={subjectPick.subjectId}
              onChange={(e) => setSubjectPick((p) => ({ ...p, subjectId: e.target.value }))}
              className="flex-1"
            >
              <option value="">Add subject...</option>
              {availableSubjects.map((s) => (
                <option key={s._id} value={s._id}>{s.name} ({s.code})</option>
              ))}
            </SelectField>
            <SelectField
              label=""
              value={subjectPick.teacherId}
              onChange={(e) => setSubjectPick((p) => ({ ...p, teacherId: e.target.value }))}
              className="flex-1"
            >
              <option value="">Teacher (optional)...</option>
              {allStaff.map((s) => (
                <option key={s._id} value={s._id}>{s.user.firstName} {s.user.lastName}</option>
              ))}
            </SelectField>
            <Button variant="outline" onClick={onAddSubject} className="self-end">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        )}
      </section>

      {/* Roster */}
      <section className="mt-6 border-t border-navy-100 pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">
          Students ({students.length}{classDoc.capacity ? ` / ${classDoc.capacity}` : ""})
        </h3>
        {students.length === 0 ? (
          <p className="mt-1.5 text-sm text-navy-500">No students in this class yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-navy-100">
            {students.map((s) => (
              <li key={s._id} className="flex items-center justify-between py-2 text-sm">
                <span>{s.user.firstName} {s.user.lastName} <span className="text-navy-400">({s.studentId})</span></span>
                {canManage && (
                  <button onClick={() => onRemoveStudent(s._id)} className="text-navy-400 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canManage && (
          <form onSubmit={onSearchStudents} className="mt-3 flex gap-2">
            <TextField
              label=""
              placeholder="Search unassigned students by name..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="flex-1"
            />
            <Button variant="outline" type="submit" className="self-start">Search</Button>
          </form>
        )}

        {studentResults.length > 0 && (
          <ul className="mt-2 divide-y divide-navy-100 rounded-md border border-navy-100">
            {studentResults.map((s) => (
              <li key={s._id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>{s.user.firstName} {s.user.lastName} <span className="text-navy-400">({s.studentId})</span></span>
                <button onClick={() => onAddStudent(s._id)} className="flex items-center gap-1 text-navy-700 hover:text-navy-900">
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}
