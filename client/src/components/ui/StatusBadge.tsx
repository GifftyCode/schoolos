import { useT } from "@/lib/i18n";
import { Badge, type BadgeTone } from "./Badge";

// One place that decides what each domain status looks like.
const TONES: Record<string, BadgeTone> = {
  // success
  active: "success", present: "success", submitted: "success", accepted: "success",
  paid: "success", verified: "success",
  // warning
  on_leave: "warning", late: "warning", under_review: "warning", documents_required: "warning",
  waitlisted: "warning", partially_paid: "warning", pending_verification: "warning",
  // danger
  absent: "danger", missed: "danger", rejected: "danger", unpaid: "danger", overdue: "danger",
  // info
  interview_scheduled: "info", assessment_scheduled: "info",
  // accent
  enrolled: "accent",
  // neutral
  inactive: "neutral", graduated: "neutral", excused: "neutral", pending: "neutral",
  draft: "neutral", cancelled: "neutral", waived: "neutral", graded: "neutral", withdrawn: "neutral",
};

export function StatusBadge({ status }: { status?: string | null }) {
  const t = useT();
  if (!status) return null;
  return (
    <Badge tone={TONES[status] ?? "neutral"} dot className="capitalize">
      {t(status.replace(/_/g, " "))}
    </Badge>
  );
}
