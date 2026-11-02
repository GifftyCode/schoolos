import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { libraryApi } from "@/api/libraryApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { BookItem } from "@/types/library";
import { useLibraryMutation } from "./hooks";

const blank = { title: "", authors: "", isbn: "", publisher: "", year: "", category: "", language: "English", shelf: "", price: "", description: "", copies: "1" };

/** Add a title to the catalogue (with its first copies) or edit one. */
export function BookModal({ open, onClose, book }: { open: boolean; onClose: () => void; book: BookItem | null }) {
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string>();
  const [touched, setTouched] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const save = useLibraryMutation((body: Parameters<typeof libraryApi.createBook>[0]) => (book ? libraryApi.updateBook(book._id, body) : libraryApi.createBook(body)));

  useEffect(() => {
    if (!open) return;
    setCodes(null); setError(undefined); setTouched(false);
    setF(book ? { title: book.title, authors: book.authors.join(", "), isbn: book.isbn, publisher: book.publisher, year: book.year ? String(book.year) : "", category: book.category, language: book.language, shelf: book.shelf, price: book.price ? String(book.price) : "", description: book.description, copies: "1" } : blank);
  }, [open, book]);

  const set = (k: keyof typeof blank) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });
  const submit = async () => {
    setTouched(true); setError(undefined);
    if (!f.title.trim()) return;
    try {
      const res = (await save.mutateAsync({ title: f.title.trim(), authors: f.authors, isbn: f.isbn || undefined, publisher: f.publisher || undefined, year: f.year ? Number(f.year) : "", category: f.category || undefined, language: f.language || undefined, shelf: f.shelf || undefined, description: f.description || undefined, price: f.price ? Number(f.price) : 0, ...(book ? {} : { copies: Number(f.copies || 0) }) })) as { barcodes?: string[] };
      if (!book && res.barcodes?.length) setCodes(res.barcodes);
      else { toast.success(book ? "Saved" : "Book added"); onClose(); }
    } catch (e) { setError(getErrorMessage(e)); }
  };

  if (codes) {
    return (
      <Modal open onClose={onClose} title="Book added" description="Write each barcode on a label inside the front cover." footer={<Button onClick={onClose}>Done</Button>}>
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm" aria-label="New barcodes">{codes.map((c) => <li key={c} className="rounded-control border border-line px-3 py-2">{c}</li>)}</ul>
      </Modal>
    );
  }
  return (
    <Modal open={open} onClose={onClose} title={book ? "Edit book" : "Add a book"} maxWidth="max-w-2xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={save.isPending}>{book ? "Save changes" : "Add book"}</Button></>}>
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        <TextField label="Title" required error={touched && !f.title.trim() ? "Title is required" : undefined} {...set("title")} />
        <TextField label="Author(s)" hint="Separate several with commas." {...set("authors")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Category" placeholder="Fiction, Mathematics…" {...set("category")} />
          <TextField label="Shelf" placeholder="B3" {...set("shelf")} />
          <TextField label="ISBN" {...set("isbn")} />
          <TextField label="Publisher" {...set("publisher")} />
          <TextField label="Year" type="number" {...set("year")} />
          <TextField label="Language" {...set("language")} />
          <TextField label="Replacement cost" type="number" min="0" step="0.01" hint="Charged if a copy is lost." {...set("price")} />
          {!book && <TextField label="Copies to add" type="number" min="0" max="100" {...set("copies")} />}
        </div>
        <Textarea label="Description" rows={3} {...(set("description") as object)} />
      </div>
    </Modal>
  );
}
