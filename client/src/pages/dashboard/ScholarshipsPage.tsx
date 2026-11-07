import { PageHeader } from "@/components/layout/PageHeader";
import { Scholarships } from "@/features/scholarships/Scholarships";

export default function ScholarshipsPage() {
  return (
    <>
      <PageHeader title="Scholarships" description="Scholarships, bursaries and fee concessions, and what each has taken off the fees." />
      <Scholarships />
    </>
  );
}
