import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useAway } from "./hooks";
import { RequestSummary } from "./RequestRow";

export function AwayPanel() {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const { data, isLoading, isError, error } = useAway(date, Boolean(date));
  return (
    <div className="space-y-4">
      <div className="max-w-56"><TextField label="Day" type="date" value={date} onChange={(e) => setDate(e.target.value)} hint="Who has approved leave on this day, so cover can be arranged." /></div>
      {isLoading ? <Skeleton className="h-24" /> : isError ? <Alert type="error">{getErrorMessage(error)}</Alert> : data && data.away.length > 0 ? (
        <Card className="p-0"><ul className="divide-y divide-line" aria-label="Staff away">{data.away.map((r) => <li key={r._id} className="p-4"><RequestSummary r={r} showStaff /></li>)}</ul></Card>
      ) : (
        <EmptyState title="Everyone is in" description="Nobody has approved leave on this day." />
      )}
    </div>
  );
}
