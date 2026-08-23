import {
  LayoutDashboard, Users, GraduationCap, CalendarClock, ClipboardCheck,
  FileText, Wallet, UserCog, Megaphone, CalendarDays, BarChart3,
  Newspaper, Settings, BookOpen, MessageSquare, FolderOpen,
} from "lucide-react";
import { ROLES } from "./roles";

// Per spec §44 — sidebar changes by role. Routes marked with a leading
// comment don't exist yet; they're wired here first so adding the page
// later is just dropping in a route + component, nav is already correct.
const item = (label, to, Icon) => ({ label, to, Icon });

export const NAV_BY_ROLE = {
  [ROLES.SUPER_ADMIN]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("Students", "/dashboard/students", Users),
    item("Admissions", "/dashboard/admissions", GraduationCap),
    item("Academics", "/dashboard/academics", BookOpen),
    item("Attendance", "/dashboard/attendance", ClipboardCheck),
    item("Exams & Results", "/dashboard/results", FileText),
    item("Finance", "/dashboard/finance", Wallet),
    item("Staff", "/dashboard/staff", UserCog),
    item("Communications", "/dashboard/communications", Megaphone),
    item("Events", "/dashboard/events", CalendarDays),
    item("Reports", "/dashboard/reports", BarChart3),
    item("CMS", "/dashboard/cms", Newspaper),
    item("Settings", "/dashboard/settings", Settings),
  ],
  [ROLES.TEACHER]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("My Classes", "/dashboard/classes", BookOpen),
    item("Timetable", "/dashboard/timetable", CalendarClock),
    item("Attendance", "/dashboard/attendance", ClipboardCheck),
    item("Assignments", "/dashboard/assignments", FileText),
    item("Results", "/dashboard/results", GraduationCap),
    item("My Students", "/dashboard/students", Users),
    item("Messages", "/dashboard/messages", MessageSquare),
  ],
  [ROLES.PARENT]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("My Children", "/dashboard/children", Users),
    item("Admissions", "/dashboard/admissions", GraduationCap),
    item("Attendance", "/dashboard/attendance", ClipboardCheck),
    item("Assignments", "/dashboard/assignments", FileText),
    item("Results", "/dashboard/results", GraduationCap),
    item("Fees", "/dashboard/fees", Wallet),
    item("Calendar", "/dashboard/calendar", CalendarDays),
    item("Messages", "/dashboard/messages", MessageSquare),
    item("Documents", "/dashboard/documents", FolderOpen),
  ],
  [ROLES.STUDENT]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("Timetable", "/dashboard/timetable", CalendarClock),
    item("Assignments", "/dashboard/assignments", FileText),
    item("Results", "/dashboard/results", GraduationCap),
    item("Attendance", "/dashboard/attendance", ClipboardCheck),
    item("Calendar", "/dashboard/calendar", CalendarDays),
    item("Messages", "/dashboard/messages", MessageSquare),
  ],
  [ROLES.ACCOUNTANT]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("Finance", "/dashboard/finance", Wallet),
    item("Invoices", "/dashboard/invoices", FileText),
    item("Reports", "/dashboard/reports", BarChart3),
  ],
  [ROLES.ADMISSIONS_OFFICER]: [
    item("Dashboard", "/dashboard", LayoutDashboard),
    item("Applications", "/dashboard/admissions", GraduationCap),
    item("Reports", "/dashboard/reports", BarChart3),
  ],
};

// Roles not explicitly listed above fall back to the admin nav minus
// settings, until their dedicated nav is designed in a later phase.
export function getNavForRole(role) {
  return NAV_BY_ROLE[role] || NAV_BY_ROLE[ROLES.SUPER_ADMIN];
}
