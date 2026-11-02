import { PageHeader } from "@/components/layout/PageHeader";
import { Insights } from "@/features/analytics/Insights";

export default function InsightsPage() {
  return (<><PageHeader title="Insights" description="How the school is doing: students, attendance, results and fees." /><Insights /></>);
}
