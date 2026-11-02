import { PageHeader } from "@/components/layout/PageHeader";
import { Supplies } from "@/features/inventory/Supplies";

export default function SuppliesPage() {
  return (
    <>
      <PageHeader title="Supplies" description="Ask the school stores for what you need, and see how your requests are getting on." />
      <Supplies />
    </>
  );
}
