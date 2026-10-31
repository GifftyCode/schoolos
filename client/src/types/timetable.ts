export type SlotKind = "lesson" | "break" | "lunch" | "assembly";

export interface Slot {
  _id: string;
  name: string;
  kind: SlotKind;
  startTime: string;
  endTime: string;
}

export type RoomType = "classroom" | "laboratory" | "hall" | "library" | "gym" | "studio" | "other";

export interface Room {
  _id: string;
  name: string;
  type: RoomType;
  capacity?: number | null;
  status: "active" | "archived";
}

export interface PersonRef {
  _id: string;
  name: string | null;
}

export interface Lesson {
  entryId: string;
  dayOfWeek: number;
  date?: string;
  slot: Slot;
  class: { _id: string; name: string };
  subject: { _id: string; name: string; code?: string };
  teacher: PersonRef | null;
  room: { _id: string; name: string } | null;
  cover: { _id: string; substitute: PersonRef | null; reason: string | null } | null;
}

export interface WeekDay {
  date: string;
  dayOfWeek: number;
  termId: string | null;
  term: string | null;
  /** Title of a whole-school holiday on this day, if any. */
  closed?: string | null;
  lessons: Lesson[];
}

export interface Week {
  weekOf: string;
  slots: Slot[];
  days: WeekDay[];
}

export interface WeekScope {
  mine?: boolean;
  classId?: string;
  teacherId?: string;
  studentId?: string;
}

export interface Clash {
  teacher: string;
  day: string;
  period: string;
  lessons: { entryId: string; class: string; subject: string }[];
}

export interface CoverItem {
  _id: string;
  date: string;
  reason: string | null;
  substitute: PersonRef | null;
  lesson: Lesson;
}

export const DAY_LABELS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
