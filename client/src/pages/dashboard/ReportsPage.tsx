import { PageHeader } from "@/components/layout/PageHeader";
import { Reports } from "@/features/reports/Reports";

export default function ReportsPage() {
  return (<><PageHeader title="Reports" description="Download the school's key lists as spreadsheets." /><Reports /></>);
}
