import type { AttendanceStatus, MyLesson } from "@/features/attendance/api";

export interface CachedRow { studentId: string; studentCode: string; name: string; status: AttendanceStatus | null; remarks: string }
export interface PackLesson { lesson: MyLesson; sheet: CachedRow[] | null }
export interface PackClass { classId: string; className: string; sheet: CachedRow[] }

/** Everything a teacher needs to take today's registers with no signal. Kept for a short time, then discarded. */
export interface OfflinePack { userId: string; date: string; builtAt: number; lessons: PackLesson[]; classes: PackClass[] }

export interface QueuedEntry { studentId: string; name: string; status: AttendanceStatus; remarks?: string; /** what the screen showed when the register was opened (null = no mark yet) */ baseline: AttendanceStatus | null }
export interface QueuedConflict { studentId: string; name: string; current: AttendanceStatus | null; yours: AttendanceStatus }
export type QueueState = "waiting" | "conflict" | "failed";

/** A register taken on this device that hasn't reached the server yet. */
export interface QueuedRegister {
  id: string;
  userId: string;
  kind: "lesson" | "daily";
  savedAt: number;
  /** "Mathematics · Year 7 Gold" and "Period 1, 08:00–08:40" for display */
  label: string;
  sub: string;
  ref: { classId: string; date: string; subjectId?: string; slotId?: string };
  entries: QueuedEntry[];
  state: QueueState;
  error?: string;
  conflicts?: QueuedConflict[];
  attempts: number;
}

export const lessonKey = (r: { classId: string; subjectId?: string; slotId?: string; date: string }) => `${r.classId}:${r.subjectId ?? ""}:${r.slotId ?? ""}:${r.date}`;
