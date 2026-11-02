import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { BookInput, BookItem, CopyItem, FineItem, LibrarySettings, LibraryStats, LoanItem, MemberHit, MyLibrary } from "@/types/library";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);
interface Page<T> { items: T[]; total: number; page: number; totalPages?: number }

export const libraryApi = {
  books: (params: { q?: string; category?: string; available?: boolean; page?: number; limit?: number }) =>
    unwrap<Page<BookItem> & { categories: string[] }>(api.get("/library/books", { params: { ...params, available: params.available ? "true" : undefined } })),
  book: (id: string) => unwrap<{ book: BookItem; copies?: CopyItem[]; reservations?: { _id: string; user: string; status: string; since: string }[] }>(api.get(`/library/books/${id}`)),
  createBook: (body: BookInput) => unwrap<{ book: BookItem; barcodes: string[] }>(api.post("/library/books", body)),
  updateBook: (id: string, body: Partial<BookInput>) => unwrap<{ book: BookItem }>(api.patch(`/library/books/${id}`, body)),
  removeBook: (id: string) => api.delete(`/library/books/${id}`),
  addCopies: (id: string, count: number) => unwrap<{ barcodes: string[] }>(api.post(`/library/books/${id}/copies`, { count })),
  setCopy: (id: string, body: { status: string; note?: string }) => unwrap<{ copy: CopyItem }>(api.patch(`/library/copies/${id}`, body)),
  reserve: (id: string) => unwrap<{ reservation: { _id: string } }>(api.post(`/library/books/${id}/reserve`)),
  cancelReservation: (id: string) => api.delete(`/library/reservations/${id}`),

  me: () => unwrap<MyLibrary>(api.get("/library/me")),
  children: () => unwrap<{ children: { student: { id: string; name: string }; active: LoanItem[]; fines: FineItem[] }[] }>(api.get("/library/children")).then((d) => d.children),
  renew: (id: string) => unwrap<{ loan: LoanItem }>(api.post(`/library/loans/${id}/renew`)),

  members: (q: string) => unwrap<{ members: MemberHit[] }>(api.get("/library/members", { params: { q } })).then((d) => d.members),
  lookup: (code: string) => unwrap<{ barcode: string; status: string; book: { id: string; title: string; authors: string[] }; loan: LoanItem | null }>(api.get(`/library/barcode/${encodeURIComponent(code)}`)),
  lend: (barcode: string, borrowerId: string) => unwrap<{ loan: LoanItem }>(api.post("/library/loans", { barcode, borrowerId })),
  giveBack: (id: string, body: { outcome: string; note?: string; damageFine?: number; replacementCost?: number }) =>
    unwrap<{ loan: LoanItem; fines: FineItem[]; overdueDays: number }>(api.post(`/library/loans/${id}/return`, body)),
  loans: (params: { status: string; q?: string; page?: number }) => unwrap<Page<LoanItem>>(api.get("/library/loans", { params })),
  fines: (params: { status: string; page?: number }) => unwrap<Page<FineItem>>(api.get("/library/fines", { params })),
  payFine: (id: string, note?: string) => unwrap<{ fine: FineItem }>(api.post(`/library/fines/${id}/pay`, { note })),
  waiveFine: (id: string, note: string) => unwrap<{ fine: FineItem }>(api.post(`/library/fines/${id}/waive`, { note })),
  stats: () => unwrap<LibraryStats>(api.get("/library/stats")),
  settings: () => unwrap<{ settings: LibrarySettings }>(api.get("/library/settings")).then((d) => d.settings),
  saveSettings: (s: LibrarySettings) => unwrap<{ settings: LibrarySettings }>(api.put("/library/settings", s)).then((d) => d.settings),
};
