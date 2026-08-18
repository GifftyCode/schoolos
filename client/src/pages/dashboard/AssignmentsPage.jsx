import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import TeacherAssignmentsView from "./TeacherAssignmentsView";
import StudentAssignmentsView from "./StudentAssignmentsView";
import ParentAssignmentsView from "./ParentAssignmentsView";

const MARKER_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR,
];

export default function AssignmentsPage() {
  const { user } = useAuth();

  if (MARKER_ROLES.includes(user?.role)) return <TeacherAssignmentsView />;
  if (user?.role === ROLES.PARENT) return <ParentAssignmentsView />;
  if (user?.role === ROLES.STUDENT) return <StudentAssignmentsView />;

  return null;
}
