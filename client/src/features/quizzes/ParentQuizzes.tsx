import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { studentProfileApi } from "@/features/students/api";
import { useChildQuizzes } from "./hooks";

function ChildResults({ studentId }: { studentId: string }) {
  const t = useT();
  const { data, isLoading, isError, error } = useChildQuizzes(studentId);
  if (isLoading) return <Skeleton className="h-32 rounded-card" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (data.items.length === 0) return <Card><EmptyState icon={ClipboardList} title="No quiz results yet" description="Marks from online quizzes and exams appear here after your child submits them." /></Card>;
  return (
    <ul className="space-y-3">
      {data.items.map((i, k) => (
        <li key={`${i.quizId}-${k}`}>
          <Card><CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-medium text-fg">{i.title}</h2>
              <p className="text-sm text-fg-muted">{i.subject} · {t(i.kind)} · {i.result.submittedAt ? formatDateTime(i.result.submittedAt) : ""}</p>
            </div>
            {i.result.released ? <Badge tone="info">{i.result.score} / {i.result.maxScore}{i.result.percentage !== null && i.result.percentage !== undefined ? ` · ${i.result.percentage}%` : ""}</Badge> : <Badge tone="neutral">{t("Not shared yet")}</Badge>}
          </CardContent></Card>
        </li>
      ))}
    </ul>
  );
}

/** A parent's view: each child's online quiz and exam marks. */
export function ParentQuizzes() {
  const kids = useQuery({ queryKey: ["student", "mine", "children"], queryFn: studentProfileApi.myChildren });
  const [active, setActive] = useState("");
  if (kids.isLoading) return <Skeleton className="h-32 rounded-card" />;
  if (kids.isError || !kids.data) return <Alert type="error">{getErrorMessage(kids.error)}</Alert>;
  if (kids.data.length === 0) return <Card><EmptyState icon={ClipboardList} title="No children linked yet" description="Once a child is enrolled, their quiz results appear here." /></Card>;
  const current = kids.data.find((c) => c._id === active) ?? kids.data[0]!;
  return (
    <div className="space-y-4">
      {kids.data.length > 1 && <Tabs tabs={kids.data.map((c) => ({ value: c._id, label: `${c.user.firstName} ${c.user.lastName}` }))} active={current._id} onChange={setActive} />}
      <ChildResults studentId={current._id} />
    </div>
  );
}
