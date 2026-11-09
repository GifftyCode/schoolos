import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { dashboardApi } from "@/api/dashboardApi";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatLongToday, greeting } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLE_LABELS } from "@/utils/roles";
import { LeadershipHome } from "./home/LeadershipHome";
import { UpcomingEvents } from "./home/UpcomingEvents";
import { ClinicHome, GateHome, LibraryHome, StoresHome, TransportHome } from "./home/DepartmentHomes";
import {
  AccountantHome, AdmissionsHome, GenericHome, HrHome, ParentHome, StudentHome, TeacherHome,
} from "./home/RoleHomes";

function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-32 rounded-card" />)}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Skeleton className="h-80 rounded-card xl:col-span-2" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    </div>
  );
}

export default function DashboardHome() {
  const { user } = useAuth();
  const t = useT();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["dashboard"],
    queryFn: dashboardApi.get,
    staleTime: 60_000,
  });

  return (
    <>
      <PageHeader
        eyebrow={`${formatLongToday()}`}
        title={`${t(greeting())}, ${user?.firstName ?? ""}`}
        description={user ? t("Signed in as {role}.", { role: t(ROLE_LABELS[user.role]) }) : undefined}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void refetch()} loading={isFetching && !isLoading} aria-label={t("Refresh dashboard")}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> {t("Refresh")}
          </Button>
        }
      />

      {isLoading && <HomeSkeleton />}
      {isError && (
        <div className="space-y-3">
          <Alert type="error" title={t("We couldn't load your dashboard")}>{getErrorMessage(error)}</Alert>
          <Button variant="secondary" onClick={() => void refetch()}>{t("Try again")}</Button>
        </div>
      )}
      {data && (
        <div className="animate-rise">
          {data.kind === "leadership" && <LeadershipHome data={data} />}
          {data.kind === "accountant" && <AccountantHome data={data} />}
          {data.kind === "admissions" && <AdmissionsHome data={data} />}
          {data.kind === "hr" && <HrHome data={data} />}
          {data.kind === "teacher" && <TeacherHome data={data} />}
          {data.kind === "parent" && <ParentHome data={data} />}
          {data.kind === "student" && <StudentHome data={data} />}
          {data.kind === "library" && <LibraryHome data={data} />}
          {data.kind === "clinic" && <ClinicHome data={data} />}
          {data.kind === "stores" && <StoresHome data={data} />}
          {data.kind === "transport" && <TransportHome data={data} />}
          {data.kind === "gate" && <GateHome data={data} />}
          {data.kind === "generic" && <GenericHome />}
          <UpcomingEvents events={data.upcomingEvents ?? []} />
        </div>
      )}
    </>
  );
}
