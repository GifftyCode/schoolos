export type Outcome = "returned_to_class" | "rested" | "sent_home" | "referred" | "emergency";
export const OUTCOME_LABEL: Record<Outcome, string> = { returned_to_class: "Back to class", rested: "Rested in the sick bay", sent_home: "Sent home", referred: "Referred for medical care", emergency: "Emergency" };

export interface StudentRef { id: string; name: string; studentId: string; className: string }
export interface StudentHit extends StudentRef { allergies: string; conditions: string; medications: string }

export interface Visit {
  _id: string; visitedAt: string; complaint: string; symptoms: string; temperature: number | null; pulse: number | null; assessment: string; treatment: string;
  medications: { name: string; dose: string; quantity: number | null }[]; outcome: Outcome; notes?: string; followUpDate: string | null; parentNotifiedAt: string | null; editedAt: string | null;
  student?: StudentRef | null; recordedBy?: string;
}

export interface Immunisation { _id: string; vaccine: string; dose: string; dateGiven: string; batch?: string; notes?: string }

export interface StudentSummary {
  student: StudentRef & { dateOfBirth: string | null; gender: string; bloodGroup: string; genotype: string; dietaryNotes: string; doctorName: string; doctorPhone: string; allergies: string; conditions: string; medications: string };
  contacts: { name: string; relationship: string; phone: string }[]; pickup: { name: string; relationship?: string; phone?: string }[];
  visits: Visit[]; immunisations: Immunisation[];
}

export interface StockItem { id: string; name: string; unit: string; quantity: number; reorderLevel: number; expiryDate: string | null; batch: string; notes: string; low: boolean; expired: boolean }
export interface StockAlert { id: string; name: string; kind: "low" | "expiry"; date?: string; daysLeft?: number; quantity?: number; unit?: string; reorderLevel?: number }

export interface ClinicStats { days: number; today: number; perDay: { date: string; visits: number }[]; complaints: { complaint: string; visits: number }[]; outcomes: Record<string, number>; frequentVisitors: { student: StudentRef; visits: number }[] }

export interface HealthChild { student: { id: string; name: string }; visits: Visit[]; immunisations: Immunisation[] }

export interface VisitInput {
  studentId: string; complaint: string; symptoms?: string; temperature?: number | ""; pulse?: number | ""; assessment?: string; treatment?: string;
  medications: { name: string; dose?: string; stockItem?: string; quantity?: number }[]; outcome: Outcome; notes?: string; followUpDate?: string;
}
