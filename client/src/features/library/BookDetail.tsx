import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { libraryApi } from "@/api/libraryApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { BookModal } from "./BookModal";
import { useBook, useLibraryMutation } from "./hooks";

const TONE: Record<string, BadgeTone> = { available: "success", on_loan: "info", damaged: "warning", lost: "danger", withdrawn: "neutral" };
const LABEL: Record<string, string> = { available: "On the shelf", on_loan: "On loan", damaged: "Damaged", lost: "Lost", withdrawn: "Withdrawn" };

export function BookDetail({ id, onClose, desk, canBorrow }: { id: string; onClose: () => void; desk: boolean; canBorrow: boolean }) {
  const { data, isLoading, isError, error } = useBook(id);
  const [editing, setEditing] = useState(false);
  const reserve = useLibraryMutation(() => libraryApi.reserve(id));
  const addCopies = useLibraryMutation((n: number) => libraryApi.addCopies(id, n));
  const setCopy = useLibraryMutation((v: { copy: string; status: string }) => libraryApi.setCopy(v.copy, { status: v.status }));

  if (isLoading) return <Modal open onClose={onClose} title="Loading…"><Skeleton className="h-40" /></Modal>;
  if (isError || !data) return <Modal open onClose={onClose} title="Book"><Alert type="error">{getErrorMessage(error)}</Alert></Modal>;
  const { book, copies } = data;
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); } };

  return (
    <Modal open onClose={onClose} title={book.title} description={book.authors.join(", ") || undefined} maxWidth="max-w-2xl">
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          {[["Category", book.category], ["Shelf", book.shelf], ["Language", book.language], ["Publisher", book.publisher], ["Year", book.year ? String(book.year) : ""], ["ISBN", book.isbn]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-fg-subtle">{k}</dt><dd className="font-medium text-fg">{v}</dd></div>
          ))}
        </dl>
        {book.description && <p className="text-sm text-fg-muted">{book.description}</p>}

        <div className="flex flex-wrap items-center gap-3 rounded-control bg-sunken px-4 py-3">
          <span className="text-sm text-fg" role="status">
            {book.copies.available > 0 ? <><strong>{book.copies.available}</strong> of {book.copies.total} {book.copies.total === 1 ? "copy" : "copies"} on the shelf</> : book.copies.total > 0 ? "All copies are out on loan" : "No copies in the collection"}
          </span>
          {canBorrow && book.copies.available === 0 && book.copies.total > 0 && (book.reservation
            ? <Badge tone={book.reservation === "ready" ? "success" : "info"} dot>{book.reservation === "ready" ? "Ready for you at the desk" : "You're in the queue"}</Badge>
            : <Button size="sm" onClick={() => act(() => reserve.mutateAsync(undefined), "Reserved. We'll tell you when it's ready.")} loading={reserve.isPending}>Reserve this book</Button>)}
        </div>

        {desk && copies && (
          <section aria-labelledby="copies-h" className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 id="copies-h" className="font-display text-base font-medium text-fg">Copies</h3>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit</Button>
                <Button size="sm" variant="secondary" onClick={() => act(() => addCopies.mutateAsync(1), "Copy added")} loading={addCopies.isPending}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a copy</Button>
              </div>
            </div>
            <ul className="divide-y divide-line rounded-control border border-line" aria-label="Copies">
              {copies.map((c) => (
                <li key={c._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span><span className="font-mono text-fg">{c.barcode}</span>{c.loan && <span className="block text-xs text-fg-subtle">{c.loan.borrower}, due {formatDay(c.loan.dueDate)}</span>}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone={TONE[c.status]} dot>{LABEL[c.status]}</Badge>
                    {c.status !== "on_loan" && (
                      <select aria-label={`Change status of ${c.barcode}`} value={c.status} className="rounded-control border border-line bg-surface px-2 py-1 text-xs"
                        onChange={(e) => act(() => setCopy.mutateAsync({ copy: c._id, status: e.target.value }), "Saved")}>
                        {["available", "damaged", "lost", "withdrawn"].map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
                      </select>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {data.reservations && data.reservations.length > 0 && (
              <p className="text-xs text-fg-subtle">Waiting for this book: {data.reservations.map((r) => r.user).join(", ")}</p>
            )}
          </section>
        )}
      </div>
      {desk && <BookModal open={editing} onClose={() => setEditing(false)} book={book} />}
    </Modal>
  );
}
