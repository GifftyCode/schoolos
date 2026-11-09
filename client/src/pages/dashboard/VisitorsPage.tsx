import { PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { GateDesk } from "@/features/visitors/GateDesk";
import { MyVisitors } from "@/features/visitors/MyVisitors";
import { ROLES } from "@/utils/roles";

const GATE: string[] = [ROLES.GATE_OFFICER, ROLES.ADMISSIONS_OFFICER, ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];

export default function VisitorsPage() {
  const { user } = useAuth();
  const gate = Boolean(user && GATE.includes(user.role));
  return (
    <>
      <PageHeader title="Visitors" description={gate ? "Sign visitors in and out, check who may collect a child, and see who is on site." : "Tell the gate who is coming, and see who has arrived."} />
      {gate ? <GateDesk /> : <MyVisitors />}
    </>
  );
}
