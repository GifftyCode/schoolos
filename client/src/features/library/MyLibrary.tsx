import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { libraryApi } from "@/api/libraryApi";
import { formatCurrency, formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { FineItem, LoanItem } from "@/types/library";
import { useChildren, useLibraryMutation, useMyLibrary } from "./hooks";

const dueText = (l: LoanItem) => (l.overdueDays > 0 ? <Badge tone="danger" dot>{l.overdueDays} day{l.overdueDays === 1 ? "" : "s"} overdue</Badge> : <span className="text-fg-muted">Due {formatDay(l.dueDate)}</span>);

function Fines({ fines }: { fines: FineItem[] }) {
  const unpaid = fines.filter((f) => f.status === "unpaid");
  if (unpaid.length === 0) return null;
  return (
    <section aria-labelledby="fines-h" className="space-y-2">
      <h2 id="fines-h" className="font-display text-lg font-medium text-fg">Fines to pay</h2>
      <Card className="p-0"><ul className="divide-y divide-line">{unpaid.map((f) => (
        <li key={f._id} className="flex items-center justify-between gap-3 p-4 text-sm"><span>{f.book ?? "Library book"}<span className="block text-xs text-fg-subtle capitalize">{f.reason}</span></span><span className="font-medium text-fg">{formatCurrency(f.amount, f.currency)}</span></li>
      ))}</ul></Card>
      <p className="text-xs text-fg-subtle">Pay fines at the library desk.</p>
    </section>
  );
}

/** A parent sees what each child has out and owes. */
export function ChildrenLibrary() {
  const { data, isLoading, isError, error } = useChildren(true);
  if (isLoading) return <Skeleton className="h-40" />;
  if (isError) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  if (!data || data.length === 0) return <EmptyState headingLevel={2} title="No children linked yet" />;
  return (
    <div className="space-y-8">
      {data.map((c) => (
        <section key={c.student.id} aria-label={c.student.name} className="space-y-3">
          <h2 className="font-display text-lg font-medium text-fg">{c.student.name}</h2>
          {c.active.length === 0 ? <p className="text-sm text-fg-muted">No library books out right now.</p> : (
            <Card className="p-0"><ul className="divide-y divide-line">{c.active.map((l) => <li key={l._id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"><span className="font-medium text-fg">{l.book.title}</span>{dueText(l)}</li>)}</ul></Card>
          )}
          <Fines fines={c.fines} />
        </section>
      ))}
    </div>
  );
}

/** A student's or staff member's own loans, reservations and fines. */
export function MyLibrary() {
  const { data, isLoading, isError, error } = useMyLibrary();
  const renew = useLibraryMutation((id: string) => libraryApi.renew(id));
  const cancel = useLibraryMutation((id: string) => libraryApi.cancelReservation(id));
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); } };

  if (isLoading) return <Skeleton className="h-48" />;
  if (isError || !data) return <Alert type="error">{getErrorMessage(error)}</Alert>;
  return (
    <div className="space-y-8">
      <section aria-labelledby="out-h" className="space-y-2">
        <h2 id="out-h" className="font-display text-lg font-medium text-fg">Books you have</h2>
        {data.active.length === 0 ? <EmptyState headingLevel={2} title="No books out" description="Borrow from the library desk. Search the catalogue to find something to read." /> : (
          <Card className="p-0"><ul className="divide-y divide-line">{data.active.map((l) => (
            <li key={l._id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span><span className="block font-medium text-fg">{l.book.title}</span><span className="block text-sm">{dueText(l)}{l.renewals > 0 && <span className="text-fg-subtle"> · renewed {l.renewals}×</span>}</span></span>
              <Button size="sm" variant="secondary" disabled={l.overdueDays > 0} onClick={() => act(() => renew.mutateAsync(l._id), "Renewed")} aria-label={`Renew ${l.book.title}`}>Renew</Button>
            </li>
          ))}</ul></Card>
        )}
      </section>
      {data.reservations.length > 0 && (
        <section aria-labelledby="res-h" className="space-y-2">
          <h2 id="res-h" className="font-display text-lg font-medium text-fg">Reserved for you</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.reservations.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <span className="font-medium text-fg">{r.book.title}</span>
              <span className="flex items-center gap-3">
                <Badge tone={r.status === "ready" ? "success" : "info"} dot>{r.status === "ready" ? "Ready at the desk" : "In the queue"}</Badge>
                <Button size="sm" variant="ghost" onClick={() => act(() => cancel.mutateAsync(r._id), "Reservation cancelled")} aria-label={`Cancel reservation of ${r.book.title}`}>Cancel</Button>
              </span>
            </li>
          ))}</ul></Card>
        </section>
      )}
      <Fines fines={data.fines} />
      {data.history.length > 0 && (
        <section aria-labelledby="hist-h" className="space-y-2">
          <h2 id="hist-h" className="font-display text-lg font-medium text-fg">Returned recently</h2>
          <Card className="p-0"><ul className="divide-y divide-line">{data.history.map((l) => <li key={l._id} className="flex justify-between gap-3 p-4 text-sm"><span className="text-fg">{l.book.title}</span><span className="text-fg-subtle">{l.returnedAt ? formatDay(l.returnedAt) : ""}</span></li>)}</ul></Card>
        </section>
      )}
    </div>
  );
}
