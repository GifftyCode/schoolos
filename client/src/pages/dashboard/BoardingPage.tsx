import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/utils/roles";
import { ExeatsTab } from "@/features/boarding/ExeatsTab";
import { Family } from "@/features/boarding/Family";
import { useHouses } from "@/features/boarding/hooks";
import { HousesTab } from "@/features/boarding/HousesTab";
import { Overview } from "@/features/boarding/Overview";
import { RollTab } from "@/features/boarding/RollTab";
import { VisitorsTab } from "@/features/boarding/VisitorsTab";

export default function BoardingPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const parent = user?.role === ROLES.PARENT;
  const houses = useHouses(!parent); // families only see their own child, never the houses list
  if (parent) return (<><PageHeader title="Boarding" description="Where your child sleeps, who looks after them, and exeats." /><Family /></>);

  const list = houses.data?.houses.map((h) => ({ id: h.id, name: h.name })) ?? [];
  const tabs = [{ value: "overview", label: "Overview" }, { value: "houses", label: "Houses" }, { value: "exeats", label: "Exeats" }, { value: "roll", label: "Roll call" }, { value: "visitors", label: "Visitors" }];
  const wanted = params.get("tab") ?? "overview";
  const active = tabs.some((t) => t.value === wanted) ? wanted : "overview";
  const go = (v: string) => setParams(v === "overview" ? {} : { tab: v });
  const noHouses = !houses.isLoading && list.length === 0;
  return (
    <>
      <PageHeader title="Boarding" description="Houses and beds, exeats, roll calls and visitors." />
      {!noHouses && <Tabs tabs={tabs} active={active} onChange={go} className="mb-6" />}
      {(noHouses || active === "overview") && <Overview onTab={go} />}
      {!noHouses && active === "houses" && <HousesTab selected={params.get("house")} onSelect={(id) => setParams(id ? { tab: "houses", house: id } : { tab: "houses" })} />}
      {!noHouses && active === "exeats" && <ExeatsTab houses={list} />}
      {!noHouses && active === "roll" && <RollTab houses={list} />}
      {!noHouses && active === "visitors" && <VisitorsTab houses={list} />}
    </>
  );
}
