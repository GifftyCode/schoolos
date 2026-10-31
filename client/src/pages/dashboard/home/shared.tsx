import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import type { AdmissionsBlock } from "@/types/dashboard";

export const STATUS_LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  documents_required: "Documents required",
  interview_scheduled: "Interview scheduled",
  assessment_scheduled: "Assessment scheduled",
  accepted: "Accepted",
  waitlisted: "Waitlisted",
};

export function pipelineItems(a: AdmissionsBlock) {
  return a.pipeline.map((p) => ({ label: STATUS_LABELS[p.status] ?? p.status, count: p.count }));
}

export function Panel({
  title, description, children, className,
}: { title: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
