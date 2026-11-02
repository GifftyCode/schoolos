export interface VehicleItem { id: string; registration: string; name: string; type: string; make: string; capacity: number; status: "active" | "maintenance" | "retired"; insuranceExpiry: string | null; roadworthinessExpiry: string | null; lastServiceDate: string | null; nextServiceDue: string | null; notes: string }
export interface CrewItem { id: string; name: string; kind: "driver" | "minder"; phone: string; licenceNumber: string; licenceExpiry: string | null; status: "active" | "inactive"; notes: string }
export interface StopItem { id: string; name: string; pickupTime: string; dropoffTime: string }
export interface RouteItem {
  id: string; name: string; description: string; fee: number; active: boolean; seats: number; capacity: number | null;
  vehicle: VehicleItem | null; driver: { id: string; name: string; phone: string } | null; minder: { id: string; name: string; phone: string } | null; stops: StopItem[];
}
export interface RosterItem { assignmentId: string; stopId: string; direction: "both" | "morning" | "afternoon"; student: { id: string; name: string; studentId: string; className: string } }
export interface ExpiringItem { kind: "vehicle" | "driver"; id: string; label: string; what: string; date: string; daysLeft: number }
export interface Overview {
  vehicles: number; routes: number; seats: number; expiring: ExpiringItem[];
  needsAttention: { id: string; name: string; missing: string[] }[];
  today: { id: string; route: string; direction: string; status: string; boarded: number; total: number }[];
}
export type EntryStatus = "pending" | "boarded" | "absent" | "dropped";
export interface Trip {
  id: string; route: { id: string; name: string }; date: string; direction: "morning" | "afternoon"; status: "in_progress" | "completed"; startedAt: string; completedAt: string | null;
  entries: { studentId: string; name: string; className: string; stopName: string; status: EntryStatus; at: string | null }[];
}
export interface FamilyChild {
  student: { id: string; name: string };
  route: { name: string; direction: string; stop: { name: string; pickupTime: string; dropoffTime: string }; vehicle: { registration: string; name: string } | null; driver: { name: string; phone: string } | null; minder: { name: string; phone: string } | null } | null;
  today: { date: string; direction: string; route: string; stopName: string; status: EntryStatus; at: string | null; tripStatus: string }[];
  recent: { date: string; direction: string; route: string; stopName: string; status: EntryStatus; at: string | null; tripStatus: string }[];
}
export interface StudentHit { id: string; name: string; studentId: string; className: string }
