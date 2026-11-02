import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { AssetsTab } from "@/features/inventory/AssetsTab";
import { Overview } from "@/features/inventory/Overview";
import { RequestsTab } from "@/features/inventory/RequestsTab";
import { StockTab } from "@/features/inventory/StockTab";
import { SuppliersTab } from "@/features/inventory/SuppliersTab";

const TABS = [{ value: "overview", label: "Overview" }, { value: "stock", label: "Stock" }, { value: "assets", label: "Assets" }, { value: "requests", label: "Requests" }, { value: "suppliers", label: "Suppliers" }];

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") ?? "overview";
  const active = TABS.some((t) => t.value === wanted) ? wanted : "overview";
  const go = (v: string) => setParams(v === "overview" ? {} : { tab: v });
  return (
    <>
      <PageHeader title="Stores and assets" description="Stock, equipment, supply requests and suppliers." />
      <Tabs tabs={TABS} active={active} onChange={go} className="mb-6" />
      {active === "overview" && <Overview onTab={go} />}
      {active === "stock" && <StockTab />}
      {active === "assets" && <AssetsTab />}
      {active === "requests" && <RequestsTab />}
      {active === "suppliers" && <SuppliersTab />}
    </>
  );
}
