import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { BookDetail } from "./BookDetail";
import { BookModal } from "./BookModal";
import { useBooks } from "./hooks";

export function Catalogue({ desk, canBorrow }: { desk: boolean; canBorrow: boolean }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [available, setAvailable] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error } = useBooks({ q, category, available, page });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1"><TextField label="Search the catalogue" type="search" value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Title, author, ISBN or subject" /></div>
        <div className="w-48"><SelectField label="Category" value={category} onChange={(e) => reset(setCategory)(e.target.value)}><option value="">All categories</option>{data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}</SelectField></div>
        <div className="pb-3"><Checkbox label="On the shelf now" checked={available} onCheckedChange={(c) => reset(setAvailable)(c === true)} /></div>
        {desk && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add a book</Button>}
      </div>

      {isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Skeleton className="h-36" /><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
        : isError ? <Alert type="error">{getErrorMessage(error)}</Alert>
        : data && data.items.length > 0 ? (
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Books">
              {data.items.map((b) => (
                <li key={b._id}>
                  <Card className="h-full p-0">
                    <button type="button" onClick={() => setOpen(b._id)} className="flex h-full w-full flex-col items-start gap-2 p-4 text-left hover:bg-sunken" aria-label={`${b.title}${b.authors.length ? ` by ${b.authors.join(", ")}` : ""}`}>
                      <span className="font-display text-base font-medium text-fg">{b.title}</span>
                      <span className="text-sm text-fg-muted">{b.authors.join(", ") || "Author unknown"}</span>
                      <span className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                        {b.category && <Badge tone="neutral">{b.category}</Badge>}
                        <Badge tone={b.copies.available > 0 ? "success" : b.copies.total > 0 ? "warning" : "neutral"} dot>
                          {b.copies.available > 0 ? `${b.copies.available} on the shelf` : b.copies.total > 0 ? "All out" : "No copies"}
                        </Badge>
                      </span>
                    </button>
                  </Card>
                </li>
              ))}
            </ul>
            {(data.totalPages ?? 1) > 1 && (
              <div className="flex items-center justify-center gap-3">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span className="text-sm text-fg-muted">Page {page} of {data.totalPages}</span>
                <Button variant="secondary" size="sm" disabled={page >= (data.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState icon={Search} headingLevel={2} title={q || category || available ? "No books match" : "The catalogue is empty"} description={q || category || available ? "Try a different word, or clear the filters." : desk ? "Add your first book to get started." : "Books will appear here once the library adds them."} />
        )}

      {open && <BookDetail id={open} onClose={() => setOpen(null)} desk={desk} canBorrow={canBorrow} />}
      {desk && <BookModal open={adding} onClose={() => setAdding(false)} book={null} />}
    </div>
  );
}
