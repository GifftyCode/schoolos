import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import TeacherAssessmentsView from "./TeacherAssessmentsView";
import StudentResultsView from "./StudentResultsView";
import ParentResultsView from "./ParentResultsView";

const MARKER_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR,
];

export default function AssessmentsPage() {
  const { user } = useAuth();

  if (MARKER_ROLES.includes(user?.role)) return <TeacherAssessmentsView />;
  if (user?.role === ROLES.PARENT) return <ParentResultsView />;
  if (user?.role === ROLES.STUDENT) return <StudentResultsView />;

  return null;
}
