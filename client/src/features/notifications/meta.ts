import { Banknote, BedDouble, BookOpen, Bus, HeartPulse, Package, CalendarOff, Receipt, ClipboardCheck, FileText, GraduationCap, Megaphone, MessageSquare, ShieldAlert, ShieldCheck, UserPlus, type LucideIcon } from "lucide-react";
import type { NotificationCategory } from "@/types/notifications";

export const CATEGORY_ICON: Record<NotificationCategory, LucideIcon> = {
  attendance: ClipboardCheck,
  results: GraduationCap,
  fees: Banknote,
  admissions: UserPlus,
  assignments: FileText,
  behaviour: ShieldAlert,
  announcements: Megaphone,
  messages: MessageSquare,
  leave: CalendarOff,
  payroll: Receipt,
  library: BookOpen,
  transport: Bus,
  health: HeartPulse,
  inventory: Package,
  boarding: BedDouble,
  privacy: ShieldCheck,
};

/** "just now", "5 min ago", "3 h ago", "Yesterday", then a plain date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
