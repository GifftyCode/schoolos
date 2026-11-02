import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { Patterns } from "@/features/clinic/Patterns";
import { StockTab } from "@/features/clinic/StockTab";
import { Today } from "@/features/clinic/Today";

const TABS = [{ value: "today", label: "Visits" }, { value: "stock", label: "Medicine stock" }, { value: "patterns", label: "Patterns" }];

export default function ClinicPage() {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") ?? "today";
  const active = TABS.some((t) => t.value === wanted) ? wanted : "today";
  return (
    <>
      <PageHeader title="Sick bay" description="Record visits, keep medicine stock, and spot patterns. Parents are told when it matters." />
      <Tabs tabs={TABS} active={active} onChange={(v) => setParams(v === "today" ? {} : { tab: v })} className="mb-6" />
      {active === "today" && <Today />}
      {active === "stock" && <StockTab />}
      {active === "patterns" && <Patterns />}
    </>
  );
}
