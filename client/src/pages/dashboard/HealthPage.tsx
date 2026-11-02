import { PageHeader } from "@/components/layout/PageHeader";
import { HealthFamily } from "@/features/clinic/HealthFamily";

export default function HealthPage() {
  return (
    <>
      <PageHeader title="Health" description="Your children's visits to the school sick bay and vaccinations on record." />
      <HealthFamily />
    </>
  );
}
