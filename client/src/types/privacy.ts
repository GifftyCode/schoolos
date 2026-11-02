export interface PrivacyOptions { me: { id: string; name: string }; children: { id: string; name: string; studentId: string }[]; admin: boolean }
export type ErasureStatus = "pending" | "completed" | "declined" | "cancelled";
export interface ErasureRequest {
  id: string; subjectId: string; subjectName: string; subjectRole: string; requestedByName: string; requestedById: string; reason: string; status: ErasureStatus;
  decidedByName: string; decidedAt: string | null; decisionNote: string; outcome: { erased: string[]; kept: { what: string; why: string }[] } | null; createdAt: string; blockers?: string[];
}
export interface Person { id: string; name: string; email: string; role: string }
