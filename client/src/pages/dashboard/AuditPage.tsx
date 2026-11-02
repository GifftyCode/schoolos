import { PageHeader } from "@/components/layout/PageHeader";
import { AuditTrail } from "@/features/audit/AuditTrail";

export default function AuditPage() {
  return (<><PageHeader title="Audit trail" description="Who did what, and when." /><AuditTrail /></>);
}
