import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { ImportWizard } from "@/features/import/ImportWizard";
import { ROLES } from "@/utils/roles";
import type { ImportKind } from "@/types/import";

export default function ImportPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = user?.role;
  const kinds: { value: ImportKind; label: string }[] = [
    ...(role === ROLES.ADMIN || role === ROLES.SUPER_ADMIN || role === ROLES.ADMISSIONS_OFFICER ? [{ value: "students" as const, label: "Students and families" }] : []),
    ...(role === ROLES.ADMIN || role === ROLES.SUPER_ADMIN || role === ROLES.HR_MANAGER ? [{ value: "staff" as const, label: "Staff" }] : []),
  ];
  const wanted = params.get("type");
  const active = (kinds.find((k) => k.value === wanted) ?? kinds[0])?.value ?? "students";
  return (
    <>
      <PageHeader title="Import" description="Add many people at once from a spreadsheet." />
      {kinds.length > 1 && <Tabs tabs={kinds} active={active} onChange={(v) => setParams({ type: v })} className="mb-6" />}
      <ImportWizard key={active} kind={active} />
    </>
  );
}
