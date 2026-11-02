export interface BookItem {
  _id: string; title: string; authors: string[]; isbn: string; publisher: string; year: number | null; category: string; language: string; shelf: string; description: string; price: number;
  copies: { total: number; available: number; onLoan: number };
  reservation?: "waiting" | "ready";
}

export interface CopyItem { _id: string; barcode: string; status: "available" | "on_loan" | "damaged" | "lost" | "withdrawn"; note: string; loan: { id: string; borrower: string; dueDate: string } | null }

export interface LoanItem {
  _id: string; book: { id: string; title: string; authors: string[] }; barcode: string; borrower?: { id: string; name: string; role: string };
  issuedAt: string; dueDate: string; renewals: number; returnedAt: string | null; outcome: "returned" | "damaged" | "lost" | null; overdueDays: number;
}

export interface FineItem { _id: string; reason: "overdue" | "damaged" | "lost"; amount: number; currency: string; status: "unpaid" | "paid" | "waived"; resolution: string; createdAt: string; resolvedAt: string | null; borrower?: string; book?: string }

export interface MemberHit { userId: string; name: string; kind: "student" | "staff"; code: string; detail: string; loans: number; owes: number }

export interface MyLibrary {
  canBorrow: boolean; active: LoanItem[]; history: LoanItem[]; fines: FineItem[];
  reservations: { _id: string; status: "waiting" | "ready"; book: { id: string; title: string } }[];
}

export interface LibrarySettings {
  studentLoanDays: number; staffLoanDays: number; studentMaxLoans: number; staffMaxLoans: number; maxRenewals: number; finePerDay: number; maxOverdueFine: number; blockAboveFine: number; dueSoonDays: number;
}

export interface LibraryStats { titles: number; copies: number; onLoan: number; overdue: number; unpaidFines: number; reservations: number }

export interface BookInput { title: string; authors: string; isbn?: string; publisher?: string; year?: number | ""; category?: string; language?: string; shelf?: string; description?: string; price?: number; copies?: number }
