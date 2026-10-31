export const EVENT_TYPES = ["event", "holiday", "exam", "meeting", "trip", "sports", "deadline"] as const;
export type EventType = (typeof EVENT_TYPES)[number] | "term";

export interface CalendarEvent {
  _id: string;
  title: string;
  description: string;
  type: EventType;
  location: string;
  /** yyyy-mm-dd, inclusive. */
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  audienceRoles: string[];
  classes: string[];
  /** Term start/end markers come from Settings and can't be edited here. */
  derived: boolean;
  /** Owned by another module (e.g. "exam"); edit it there. */
  managedBy?: string | null;
}

export interface EventInput {
  title: string;
  description?: string;
  type: Exclude<EventType, "term">;
  location?: string;
  startDate: string;
  endDate?: string;
  allDay: boolean;
  startTime?: string | null;
  endTime?: string | null;
  audienceRoles: string[];
  classes: string[];
}
