import { CalendarDays, Flag, GraduationCap, Handshake, Palmtree, Trophy, Bus, Landmark, type LucideIcon } from "lucide-react";
import type { EventType } from "@/types/calendar";

export interface TypeMeta {
  label: string;
  Icon: LucideIcon;
  /** Chip colours as semantic-token classes (adapt to dark mode). */
  chip: string;
  dot: string;
}

export const TYPE_META: Record<EventType, TypeMeta> = {
  event: { label: "Event", Icon: CalendarDays, chip: "bg-accent-soft text-accent-strong", dot: "bg-accent" },
  holiday: { label: "Holiday", Icon: Palmtree, chip: "bg-success-soft text-success", dot: "bg-success" },
  exam: { label: "Exam", Icon: GraduationCap, chip: "bg-danger-soft text-danger", dot: "bg-danger" },
  meeting: { label: "Meeting", Icon: Handshake, chip: "bg-info-soft text-info", dot: "bg-info" },
  trip: { label: "Trip", Icon: Bus, chip: "bg-info-soft text-info", dot: "bg-info" },
  sports: { label: "Sports", Icon: Trophy, chip: "bg-success-soft text-success", dot: "bg-success" },
  deadline: { label: "Deadline", Icon: Flag, chip: "bg-warning-soft text-warning", dot: "bg-warning" },
  term: { label: "Term", Icon: Landmark, chip: "bg-sunken text-fg-muted", dot: "bg-fg-subtle" },
};
