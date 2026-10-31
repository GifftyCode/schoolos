import { Badge } from "@/components/ui/Badge";
import type { AssessmentStatus } from "./api";

const META: Record<AssessmentStatus, { label: string; tone: "neutral" | "warning" | "success" }> = {
  open: { label: "Marks open", tone: "neutral" },
  submitted: { label: "Awaiting approval", tone: "warning" },
  published: { label: "Published", tone: "success" },
};

/** Where an assessment is in the entry → moderation → published lifecycle. */
export function AssessmentStatusBadge({ status }: { status?: AssessmentStatus }) {
  const meta = META[status ?? "published"];
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>;
}
