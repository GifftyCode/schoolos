import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/utils/roles";
import { Catalogue } from "@/features/library/Catalogue";
import { Desk } from "@/features/library/Desk";
import { FinesList, LibrarySettingsPanel, LoansList } from "@/features/library/DeskLists";
import { ChildrenLibrary, MyLibrary } from "@/features/library/MyLibrary";

const DESK: string[] = [ROLES.LIBRARIAN, ROLES.ADMIN, ROLES.SUPER_ADMIN];

export default function LibraryPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = user?.role ?? "";
  const desk = DESK.includes(role);
  const parent = role === ROLES.PARENT;
  const canBorrow = !parent;

  const tabs = [
    { value: "catalogue", label: "Catalogue" },
    ...(parent ? [{ value: "children", label: "My children" }] : desk ? [] : [{ value: "mine", label: "My library" }]),
    ...(desk ? [{ value: "desk", label: "Desk" }, { value: "loans", label: "Loans" }, { value: "fines", label: "Fines" }, { value: "settings", label: "Settings" }] : []),
  ];
  const wanted = params.get("tab") ?? (desk ? "desk" : "catalogue");
  const active = tabs.some((t) => t.value === wanted) ? wanted : tabs[0]!.value;

  return (
    <>
      <PageHeader title="Library" description={desk ? "Catalogue, lending, returns and fines." : "Find books, see what you have out, and reserve what's taken."} />
      {tabs.length > 1 && <Tabs tabs={tabs} active={active} onChange={(v) => setParams({ tab: v })} className="mb-6" />}
      {active === "catalogue" && <Catalogue desk={desk} canBorrow={canBorrow} />}
      {active === "mine" && <MyLibrary />}
      {active === "children" && <ChildrenLibrary />}
      {active === "desk" && <Desk />}
      {active === "loans" && <LoansList />}
      {active === "fines" && <FinesList />}
      {active === "settings" && <LibrarySettingsPanel />}
    </>
  );
}
