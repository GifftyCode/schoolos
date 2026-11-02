import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/utils/roles";
import { RatesTab } from "@/features/payroll/RatesTab";
import { RunDetail } from "@/features/payroll/RunDetail";
import { RunsTab } from "@/features/payroll/RunsTab";
import { StaffPayTab } from "@/features/payroll/StaffPayTab";

const PREPARE: string[] = [ROLES.HR_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const APPROVE: string[] = [ROLES.ADMIN, ROLES.SUPER_ADMIN];
const PAY: string[] = [ROLES.ACCOUNTANT, ROLES.ADMIN, ROLES.SUPER_ADMIN];

export default function PayrollPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = user?.role ?? "";
  const canPrepare = PREPARE.includes(role);
  const canApprove = APPROVE.includes(role);
  const canPay = PAY.includes(role);

  const tabs = [{ value: "runs", label: "Payroll" }, ...(canPrepare ? [{ value: "staff", label: "Staff pay" }] : []), { value: "rates", label: "Rates" }];
  const runId = params.get("run");
  const wanted = params.get("tab") ?? "runs";
  const active = tabs.some((t) => t.value === wanted) ? wanted : "runs";
  const go = (next: Record<string, string>) => setParams(next);

  return (
    <>
      <PageHeader title="Payroll" description="Monthly pay for staff: salaries, PAYE, pension, payslips and the bank schedule." />
      {runId ? (
        <RunDetail id={runId} onBack={() => go({})} canPrepare={canPrepare} canApprove={canApprove} canPay={canPay} />
      ) : (
        <>
          <Tabs tabs={tabs} active={active} onChange={(v) => go(v === "runs" ? {} : { tab: v })} className="mb-6" />
          {active === "runs" && <RunsTab canPrepare={canPrepare} onOpen={(id) => go({ run: id })} />}
          {active === "staff" && <StaffPayTab />}
          {active === "rates" && <RatesTab canEdit={canApprove} />}
        </>
      )}
    </>
  );
}
