import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../utils/roles";
import FinanceDashboard from "./FinanceDashboard";
import ParentFeesView from "./ParentFeesView";

const FINANCE_VIEW_ROLES = [
  ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
];

export default function FinancePage() {
  const { user } = useAuth();

  if (FINANCE_VIEW_ROLES.includes(user?.role)) return <FinanceDashboard />;
  if (user?.role === ROLES.PARENT) return <ParentFeesView />;

  return null;
}
