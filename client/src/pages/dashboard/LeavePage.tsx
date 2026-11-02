import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/utils/roles";
import { Approvals } from "@/features/leave/Approvals";
import { AwayPanel } from "@/features/leave/AwayPanel";
import { MyLeave } from "@/features/leave/MyLeave";
import { PolicyPanel } from "@/features/leave/PolicyPanel";

const APPROVERS: string[] = [ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const POLICY_EDITORS: string[] = [ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN];

export default function LeavePage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const approver = user ? APPROVERS.includes(user.role) : false;
  const editor = user ? POLICY_EDITORS.includes(user.role) : false;

  const tabs = [
    { value: "mine", label: "My leave" },
    ...(approver ? [{ value: "approvals", label: "Approvals" }, { value: "away", label: "Who's away" }] : []),
    ...(editor ? [{ value: "policy", label: "Policy" }] : []),
  ];
  const wanted = params.get("tab") ?? "mine";
  const active = tabs.some((t) => t.value === wanted) ? wanted : "mine";

  return (
    <>
      <PageHeader title="Leave" description="Request time off, see what you have left, and keep the school covered." />
      {tabs.length > 1 && <Tabs tabs={tabs} active={active} onChange={(v) => setParams(v === "mine" ? {} : { tab: v })} className="mb-6" />}
      {active === "mine" && <MyLeave />}
      {active === "approvals" && <Approvals />}
      {active === "away" && <AwayPanel />}
      {active === "policy" && <PolicyPanel />}
    </>
  );
}
