import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/utils/roles";
import { Family } from "@/features/transport/Family";
import { ComplianceTab, PeopleTab, VehiclesTab } from "@/features/transport/FleetTabs";
import { Overview } from "@/features/transport/Overview";
import { RoutesTab } from "@/features/transport/Routes";
import { TripSheet } from "@/features/transport/TripSheet";

const MANAGERS: string[] = [ROLES.TRANSPORT_MANAGER, ROLES.ADMIN, ROLES.SUPER_ADMIN];

export default function TransportPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const manager = user ? MANAGERS.includes(user.role) : false;

  if (!manager) {
    return (<><PageHeader title="School bus" description="Your child's route, stop and journeys." /><Family /></>);
  }
  const trip = params.get("trip");
  const tabs = [{ value: "overview", label: "Today" }, { value: "routes", label: "Routes" }, { value: "vehicles", label: "Vehicles" }, { value: "people", label: "Drivers & minders" }, { value: "compliance", label: "Renewals" }];
  const wanted = params.get("tab") ?? "overview";
  const active = tabs.some((t) => t.value === wanted) ? wanted : "overview";
  const to = (next: Record<string, string>) => setParams(next);

  return (
    <>
      <PageHeader title="Transport" description="Routes, vehicles, drivers, and who is on the bus today." />
      {trip ? <TripSheet id={trip} onBack={() => history.back()} /> : (
        <>
          <Tabs tabs={tabs} active={active} onChange={(v) => to({ tab: v })} className="mb-6" />
          {active === "overview" && <Overview onTrip={(id) => to({ trip: id })} />}
          {active === "routes" && <RoutesTab selected={params.get("route")} onSelect={(id) => to(id ? { tab: "routes", route: id } : { tab: "routes" })} onTrip={(id) => to({ trip: id })} />}
          {active === "vehicles" && <VehiclesTab />}
          {active === "people" && <PeopleTab />}
          {active === "compliance" && <ComplianceTab />}
        </>
      )}
    </>
  );
}
