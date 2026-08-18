import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import { ROLES } from "./roles.js";
import { ApiError } from "./ApiError.js";

const LEADERSHIP_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER,
];

// True if `user` currently teaches the given class — as class teacher or
// a subject teacher. Used for general "which classes am I connected to"
// checks (My Classes, viewing a student's own attendance history for
// pastoral/subject reasons, future assignments/grading).
export async function isTeacherOfClass(user, classId) {
  const staff = await Staff.findOne({ user: user._id });
  if (!staff) return false;
  return Boolean(
    await Class.exists({
      _id: classId,
      $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }],
    })
  );
}

// Narrower: true only if `user` is the CLASS (form) teacher — not merely a
// subject teacher within it. A daily attendance register belongs to one
// class teacher, not every subject teacher who has a period in that class;
// this is what gates marking/viewing the whole-class register (Attendance
// module). Don't use isTeacherOfClass for that — it's intentionally broader
// and would let any subject teacher see/mark a register that isn't theirs.
export async function isClassTeacherOf(user, classId) {
  const staff = await Staff.findOne({ user: user._id });
  if (!staff) return false;
  return Boolean(await Class.exists({ _id: classId, classTeacher: staff._id }));
}

// True if `user` is specifically the teacher assigned to THIS subject
// within THIS class (not just any subject teacher in the class). Gates
// subject-level attendance — a teacher can only mark/view attendance for
// the subject(s) they actually teach, not their colleagues' subjects in
// the same class.
export async function isSubjectTeacherOf(user, classId, subjectId) {
  const staff = await Staff.findOne({ user: user._id });
  if (!staff) return false;
  return Boolean(
    await Class.exists({
      _id: classId,
      subjects: { $elemMatch: { subject: subjectId, teacher: staff._id } },
    })
  );
}

// True if `user` currently teaches the given student (via the student's class).
export async function isTeacherOfStudent(user, student) {
  if (!student.class) return false;
  return isTeacherOfClass(user, student.class._id || student.class);
}

// Central ownership check for "can this user see this student's data" —
// used by Students, Attendance, and every future per-student module
// (Assignments, Results, Finance...) so the rule lives in one place instead
// of being re-derived per feature. `student` must have `.user` and
// `.guardians[].parent` populated (at least their _id) before calling this.
export async function assertCanViewStudent(user, student) {
  if (LEADERSHIP_ROLES.includes(user.role)) return;

  if (user.role === ROLES.PARENT) {
    const isGuardian = student.guardians.some((g) => (g.parent._id || g.parent).equals(user._id));
    if (!isGuardian) throw ApiError.forbidden("You do not have access to this student's record");
    return;
  }

  if (user.role === ROLES.STUDENT) {
    const studentUserId = student.user._id || student.user;
    if (!studentUserId.equals(user._id)) {
      throw ApiError.forbidden("You do not have access to this student's record");
    }
    return;
  }

  if (user.role === ROLES.TEACHER || user.role === ROLES.FORM_TUTOR) {
    const allowed = await isTeacherOfStudent(user, student);
    if (!allowed) throw ApiError.forbidden("This student is not in one of your classes");
    return;
  }

  throw ApiError.forbidden();
}
