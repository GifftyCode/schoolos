export interface StudentRef { id: string; name: string; studentId: string; className: string; gender: string }
export interface House { id: string; name: string; gender: "boys" | "girls" | "mixed"; phone: string; notes: string; active: boolean; rooms: number; beds: number; occupied: number; free: number; away: number; houseParents: { id: string; name: string }[]; rollsToday?: { session: string; status: string }[] }
export interface RoomView { id: string; name: string; beds: number; status: "active" | "maintenance"; occupants: { allocationId: string; bed: number; student: StudentRef; away: boolean }[] }
export type ExeatStatus = "pending" | "approved" | "rejected" | "cancelled" | "out" | "returned";
export interface Exeat {
  id: string; student: StudentRef; house: { id: string; name: string }; type: string; reason: string; destination: string; leaveAt: string; returnBy: string; status: ExeatStatus; overdue: boolean;
  requestedBy: string; decidedBy: string | null; decisionNote: string; collectedBy: { name: string; relationship: string; onList: boolean } | null; outAt: string | null; returnedAt: string | null; createdAt: string;
}
export type RollStatus = "pending" | "present" | "absent" | "exeat";
export interface Roll { id: string; house: string; date: string; session: "morning" | "evening" | "lights_out"; status: "in_progress" | "completed"; completedAt: string | null; entries: { studentId: string; name: string; bed: string; status: RollStatus; at: string | null }[] }
export interface Visitor { id: string; student: StudentRef; visitorName: string; relationship: string; phone: string; onList: boolean; notes: string; arrivedAt: string; leftAt: string | null }
export interface Overview { houses: House[]; pendingExeats: number; away: number; overdue: number; manager: boolean }
export interface FamilyChild {
  student: { id: string; name: string }; boarder: boolean; house?: { name: string; phone: string }; room?: string; bed?: number; houseParents?: { name: string; phone: string }[]; exeats?: Exeat[];
  lastRoll?: { date: string; session: string; status: RollStatus } | null;
}
export const EXEAT_TYPES: Record<string, string> = { weekend: "Weekend", medical: "Medical", family_emergency: "Family emergency", holiday: "Holiday", day_out: "Day out" };
export const SESSION_LABEL: Record<string, string> = { morning: "Morning roll call", evening: "Evening prep", lights_out: "Lights out" };
