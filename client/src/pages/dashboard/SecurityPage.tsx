import { PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { ResetTwoFactor } from "@/features/security/ResetTwoFactor";
import { TwoFactor } from "@/features/security/TwoFactor";
import { ROLES } from "@/utils/roles";

export default function SecurityPage() {
  const { user } = useAuth();
  const admin = user?.role === ROLES.ADMIN || user?.role === ROLES.SUPER_ADMIN;
  return (
    <>
      <PageHeader title="Security" description="Keep your account safe." />
      <div className="space-y-6"><TwoFactor />{admin && <ResetTwoFactor />}</div>
    </>
  );
}
