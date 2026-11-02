export type AuditKind = "change" | "access" | "auth";
export type AuditOutcome = "ok" | "denied" | "failed";
export interface AuditEntry {
  id: string; at: string; actorId: string | null; actorName: string; actorRole: string; kind: AuditKind; category: string; action: string; method: string; targetId: string;
  outcome: AuditOutcome; status: number; ip: string; userAgent: string; detail: string;
}
export interface AuditFilters { kind: string; outcome: string; category: string; q: string; from: string; to: string }
export interface AuditPage { items: AuditEntry[]; categories: string[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
