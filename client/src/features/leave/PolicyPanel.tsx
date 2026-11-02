import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { leaveApi } from "@/api/leaveApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useLeaveMutation, useLeaveTypes, usePolicy } from "./hooks";

/** How many working days of each kind of leave staff get each calendar year. */
export function PolicyPanel() {
  const types = useLeaveTypes();
  const policy = usePolicy(true);
  const [draft, setDraft] = useState<Record<string, number | null>>({});
  const save = useLeaveMutation((v: Record<string, number | null>) => leaveApi.savePolicy(v));

  useEffect(() => { if (policy.data) setDraft(policy.data); }, [policy.data]);
  if (types.isLoading || policy.isLoading) return <Skeleton className="h-64" />;
  if (!types.data) return <Alert type="error">Couldn&apos;t load the leave policy.</Alert>;

  const submit = async () => {
    try { await save.mutateAsync(draft); toast.success("Leave policy saved"); } catch (e) { toast.error(getErrorMessage(e)); }
  };

  return (
    <Card className="max-w-2xl"><CardContent className="space-y-5 pt-6">
      <p className="text-sm text-fg-muted">Working days each person gets per calendar year (Monday to Friday, not counting school holidays). Changes apply to new requests and to approvals still waiting.</p>
      <ul className="space-y-4">
        {types.data.map((t) => {
          const unlimited = draft[t.id] === null;
          return (
            <li key={t.id} className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_auto]">
              <span className="text-sm font-medium text-fg">{t.label}{!t.paid && <span className="font-normal text-fg-subtle"> (unpaid)</span>}</span>
              <TextField label={`${t.label} days per year`} type="number" min="0" max="366" disabled={unlimited} value={unlimited ? "" : String(draft[t.id] ?? "")}
                onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value === "" ? 0 : Number(e.target.value) })} />
              <Checkbox label="No limit" checked={unlimited} onCheckedChange={(c) => setDraft({ ...draft, [t.id]: c === true ? null : t.entitlement ?? 0 })} />
            </li>
          );
        })}
      </ul>
      <Button onClick={submit} loading={save.isPending}>Save policy</Button>
    </CardContent></Card>
  );
}
