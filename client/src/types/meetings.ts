export interface MeetingSlot {
  start: string;
  end: string;
  booked: boolean;
  /** Set for the teacher's own view: who booked it. */
  parent?: string;
  student?: string;
  note?: string;
  /** Set when this slot is the signed-in parent's own booking. */
  mine?: boolean;
}

export interface MeetingSession {
  _id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  mode: "in_person" | "online";
  location: string;
  onlineLink: string;
  status: "open" | "cancelled";
  teacher?: { id: string; name: string };
  teacherLabel?: string;
  slots: MeetingSlot[];
  booked: number;
  total: number;
}

export interface ChildSessions {
  student: { id: string; name: string; className: string };
  sessions: MeetingSession[];
}

export interface NewSession {
  title?: string;
  date: string;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  mode: "in_person" | "online";
  location?: string;
  onlineLink?: string;
}
