import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import AdmissionsDashboard from "./AdmissionsDashboard";
import MyApplicationsView from "./MyApplicationsView";

const STAFF_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER];

export default function AdmissionsPage() {
  const { user } = useAuth();

  if (STAFF_ROLES.includes(user?.role)) return <AdmissionsDashboard />;
  if (user?.role === ROLES.PARENT) return <MyApplicationsView />;

  return null;
}
