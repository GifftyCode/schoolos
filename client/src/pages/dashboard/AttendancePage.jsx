import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import MarkAttendancePanel from "./MarkAttendancePanel";
import MyAttendanceView from "./MyAttendanceView";
import ChildrenAttendanceView from "./ChildrenAttendanceView";

const MARKER_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
  ROLES.TEACHER, ROLES.FORM_TUTOR,
];

export default function AttendancePage() {
  const { user } = useAuth();

  if (MARKER_ROLES.includes(user?.role)) return <MarkAttendancePanel />;
  if (user?.role === ROLES.PARENT) return <ChildrenAttendanceView />;
  if (user?.role === ROLES.STUDENT) return <MyAttendanceView />;

  return null;
}
