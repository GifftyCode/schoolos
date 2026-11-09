export type Purpose = "meeting" | "collect_student" | "delivery" | "contractor" | "interview" | "official" | "other";
export type VisitStatus = "expected" | "on_site" | "left" | "denied" | "cancelled";
export type IdType = "none" | "national_id" | "passport" | "drivers_licence" | "staff_card" | "other";

export interface Visit {
  _id: string; badge: string; name: string; phone: string; organisation: string; purpose: Purpose; status: VisitStatus;
  host: { id: string; name: string } | null; student: { id: string; name: string } | null;
  collectorVerified: boolean | null; collectorRelationship: string; vehiclePlate: string; idType: IdType; idLast4: string; notes: string;
  expectedAt: string | null; checkedInAt: string | null; checkedOutAt: string | null; deniedReason: string; stale: boolean;
}
export interface Desk { onSite: Visit[]; expected: Visit[]; leftToday: number }
export interface Collector { key: string; name: string; relationship: string; phone: string; source: "guardian" | "named" }
export interface CheckInInput {
  visitorId?: string; name?: string; phone?: string; organisation?: string; notes?: string; purpose: Purpose; hostId?: string; studentId?: string; collectorKey?: string;
  override?: boolean; vehiclePlate?: string; idType?: IdType; idLast4?: string;
}
export interface ExpectInput { name: string; phone?: string; organisation?: string; notes?: string; purpose: Purpose; expectedAt: string }
