import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import {
  LayoutDashboard, Users, GraduationCap, CalendarClock, ClipboardCheck, FileText, Wallet, CreditCard, CalendarOff, Landmark, Receipt, HeartPulse, Package, BedDouble, UserCog,
  Megaphone, CalendarDays, BarChart3, Settings, BookOpen, MessageSquare, FolderOpen,
  Baby, Library, Bus, Handshake, ListChecks, Award, DoorOpen, ShieldCheck, Gauge, Globe, KeyRound, FileUp, ScrollText, UserRound, type LucideIcon,
} from "lucide-react";
import { ROLES, type Role } from "@/utils/roles";

// ─────────────────────────────────────────────────────────────────────────────
// THE route registry. Routing, access control, sidebar, breadcrumbs, page
// titles and the command palette are all derived from this one list, so a link
// can never point at a page that doesn't exist or that the role can't open.
//
// To add a page: add one entry. To build a "coming soon" module: replace
// `comingSoon` with `page`.
// ─────────────────────────────────────────────────────────────────────────────

export type NavGroup = "overview" | "people" | "academics" | "finance" | "community" | "operations" | "administration";

export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "people", label: "People" },
  { id: "academics", label: "Academics" },
  { id: "finance", label: "Finance" },
  { id: "community", label: "Community" },
  { id: "operations", label: "Operations" },
  { id: "administration", label: "Administration" },
];

export interface NavPlacement {
  roles: readonly Role[];
  icon: LucideIcon;
  group: NavGroup;
  /** Overrides the route title for these roles (e.g. "My students"). */
  label?: string;
}

export interface AppRoute {
  /** Path under /dashboard ("" is the dashboard home). */
  path: string;
  title: string;
  /** Who may open it. Omitted = any signed-in user. */
  roles?: readonly Role[];
  page?: LazyExoticComponent<ComponentType>;
  /** Set while a module isn't built yet; renders an honest placeholder. */
  comingSoon?: string;
  nav?: NavPlacement[];
}

const { SUPER_ADMIN, ADMIN, PRINCIPAL, VICE_PRINCIPAL, TEACHER, FORM_TUTOR, PARENT, STUDENT } = ROLES;
const { ACCOUNTANT, ADMISSIONS_OFFICER, HR_MANAGER, LIBRARIAN, TRANSPORT_MANAGER, NURSE, STOREKEEPER } = ROLES;

const ADMINS = [SUPER_ADMIN, ADMIN] as const;
const LEADERS = [SUPER_ADMIN, ADMIN, PRINCIPAL, VICE_PRINCIPAL] as const;
const TEACHING = [TEACHER, FORM_TUTOR] as const;
const FAMILY = [PARENT, STUDENT] as const;
/** Everyone who works at the school (not parents or students). */
const STAFF_ALL = (Object.values(ROLES) as Role[]).filter((r) => r !== PARENT && r !== STUDENT);
const ALL_ROLES = Object.values(ROLES) as Role[];

export const APP_ROUTES: AppRoute[] = [
  {
    path: "",
    title: "Dashboard",
    nav: [{ roles: ALL_ROLES, icon: LayoutDashboard, group: "overview" }],
  },

  // ── People
  {
    path: "students",
    title: "Students",
    roles: [...LEADERS, ADMISSIONS_OFFICER, TEACHER],
    page: lazy(() => import("@/pages/dashboard/StudentsPage")),
    nav: [
      { roles: [...LEADERS, ADMISSIONS_OFFICER], icon: Users, group: "people" },
      { roles: [TEACHER], icon: Users, group: "people", label: "My students" },
    ],
  },
  {
    // A student's full profile. Reached from lists, not from the sidebar.
    path: "students/:id",
    title: "Student profile",
    roles: [...LEADERS, ADMISSIONS_OFFICER, TEACHING[0], TEACHING[1], PARENT],
    page: lazy(() => import("@/pages/dashboard/StudentProfilePage")),
  },
  {
    path: "profile",
    title: "My profile",
    roles: [STUDENT],
    page: lazy(() => import("@/pages/dashboard/MyProfilePage")),
    nav: [{ roles: [STUDENT], icon: UserRound, group: "people" }],
  },
  {
    path: "children",
    title: "My children",
    roles: [PARENT],
    page: lazy(() => import("@/pages/dashboard/ChildrenPage")),
    nav: [{ roles: [PARENT], icon: Baby, group: "people" }],
  },
  {
    path: "staff",
    title: "Staff",
    roles: [...ADMINS, HR_MANAGER],
    page: lazy(() => import("@/pages/dashboard/StaffPage")),
    nav: [{ roles: [...ADMINS, HR_MANAGER], icon: UserCog, group: "people" }],
  },
  {
    path: "payroll",
    title: "Payroll",
    roles: [HR_MANAGER, ACCOUNTANT, ...ADMINS],
    page: lazy(() => import("@/pages/dashboard/PayrollPage")),
    nav: [{ roles: [HR_MANAGER, ACCOUNTANT, ...ADMINS], icon: Landmark, group: "finance" }],
  },
  {
    path: "payslips",
    title: "Payslips",
    roles: STAFF_ALL,
    page: lazy(() => import("@/pages/dashboard/PayslipsPage")),
    nav: [{ roles: STAFF_ALL, icon: Receipt, group: "people" }],
  },
  {
    path: "leave",
    title: "Leave",
    roles: STAFF_ALL,
    page: lazy(() => import("@/pages/dashboard/LeavePage")),
    nav: [{ roles: STAFF_ALL, icon: CalendarOff, group: "people" }],
  },
  {
    path: "admissions",
    title: "Admissions",
    roles: [...LEADERS, ADMISSIONS_OFFICER, PARENT],
    page: lazy(() => import("@/pages/dashboard/AdmissionsPage")),
    nav: [
      { roles: [...LEADERS, PARENT], icon: GraduationCap, group: "people" },
      { roles: [ADMISSIONS_OFFICER], icon: GraduationCap, group: "people", label: "Applications" },
    ],
  },
  {
    path: "documents",
    title: "Documents",
    roles: [PARENT],
    page: lazy(() => import("@/pages/dashboard/DocumentsPage")),
    nav: [{ roles: [PARENT], icon: FolderOpen, group: "people" }],
  },

  // ── Academics
  {
    path: "academics",
    title: "Academics",
    roles: LEADERS,
    page: lazy(() => import("@/pages/dashboard/AcademicsPage")),
    nav: [{ roles: LEADERS, icon: BookOpen, group: "academics" }],
  },
  {
    path: "classes",
    title: "My classes",
    roles: TEACHING,
    page: lazy(() => import("@/pages/dashboard/MyClassesPage")),
    nav: [{ roles: TEACHING, icon: BookOpen, group: "academics" }],
  },
  {
    path: "timetable",
    title: "Timetable",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/TimetablePage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, ...FAMILY], icon: CalendarClock, group: "academics" }],
  },
  {
    path: "exams",
    title: "Exams",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/ExamsPage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, ...FAMILY], icon: ScrollText, group: "academics" }],
  },
  {
    path: "attendance",
    title: "Attendance",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/AttendancePage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, ...FAMILY], icon: ClipboardCheck, group: "academics" }],
  },
  {
    path: "assignments",
    title: "Assignments",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/AssignmentsPage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, ...FAMILY], icon: FileText, group: "academics" }],
  },
  {
    path: "quizzes",
    title: "Quizzes & exams",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/QuizzesPage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, ...FAMILY], icon: ListChecks, group: "academics" }],
  },
  {
    path: "quizzes/take/:attemptId",
    title: "Quiz",
    roles: [STUDENT],
    page: lazy(() => import("@/features/quizzes/TakeQuiz")),
  },
  {
    path: "results",
    title: "Results",
    roles: [...LEADERS, ...TEACHING, ...FAMILY],
    page: lazy(() => import("@/pages/dashboard/AssessmentsPage")),
    nav: [
      { roles: LEADERS, icon: GraduationCap, group: "academics", label: "Exams & results" },
      { roles: [...TEACHING, ...FAMILY], icon: GraduationCap, group: "academics" },
    ],
  },

  // ── Finance
  {
    path: "finance",
    title: "Finance",
    roles: [...LEADERS, ACCOUNTANT],
    page: lazy(() => import("@/pages/dashboard/FinancePage")),
    nav: [{ roles: [...LEADERS, ACCOUNTANT], icon: Wallet, group: "finance" }],
  },
  {
    path: "scholarships",
    title: "Scholarships",
    roles: [...LEADERS, ACCOUNTANT],
    page: lazy(() => import("@/pages/dashboard/ScholarshipsPage")),
    nav: [{ roles: [...LEADERS, ACCOUNTANT], icon: Award, group: "finance" }],
  },
  {
    path: "fees",
    title: "Fees",
    roles: [PARENT],
    page: lazy(() => import("@/pages/dashboard/FinancePage")),
    nav: [{ roles: [PARENT], icon: Wallet, group: "finance" }],
  },
  {
    path: "fees/payment-complete",
    title: "Payment",
    roles: [PARENT],
    page: lazy(() => import("@/pages/dashboard/PaymentCompletePage")),
  },
  {
    path: "online-payments",
    title: "Online payments",
    roles: [...LEADERS, ACCOUNTANT],
    page: lazy(() => import("@/pages/dashboard/OnlinePaymentsPage")),
    nav: [{ roles: [...LEADERS, ACCOUNTANT], icon: CreditCard, group: "finance" }],
  },

  // ── Community
  {
    path: "notifications",
    title: "Notifications",
    page: lazy(() => import("@/pages/dashboard/NotificationsPage")),
  },
  {
    path: "announcements",
    title: "Announcements",
    page: lazy(() => import("@/pages/dashboard/AnnouncementsPage")),
    nav: [{ roles: ALL_ROLES, icon: Megaphone, group: "community" }],
  },
  {
    path: "messages",
    title: "Messages",
    roles: [...LEADERS, ...TEACHING, PARENT],
    page: lazy(() => import("@/pages/dashboard/MessagesPage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, PARENT], icon: MessageSquare, group: "community" }],
  },
  {
    path: "meetings",
    title: "Meetings",
    roles: [...LEADERS, ...TEACHING, PARENT],
    page: lazy(() => import("@/pages/dashboard/MeetingsPage")),
    nav: [{ roles: [...LEADERS, ...TEACHING, PARENT], icon: Handshake, group: "community" }],
  },
  {
    path: "visitors",
    title: "Visitors",
    roles: STAFF_ALL,
    page: lazy(() => import("@/pages/dashboard/VisitorsPage")),
    nav: [{ roles: STAFF_ALL, icon: DoorOpen, group: "operations" }],
  },
  {
    path: "calendar",
    title: "Calendar & events",
    page: lazy(() => import("@/pages/dashboard/CalendarPage")),
    nav: [{ roles: ALL_ROLES, icon: CalendarDays, group: "community" }],
  },

  // ── Operations
  {
    path: "library",
    title: "Library",
    page: lazy(() => import("@/pages/dashboard/LibraryPage")),
    nav: [
      { roles: [LIBRARIAN, ...ADMINS], icon: Library, group: "operations" },
      { roles: ALL_ROLES.filter((r) => ![LIBRARIAN, ...ADMINS].includes(r as never)), icon: Library, group: "community" },
    ],
  },
  {
    path: "inventory",
    title: "Stores and assets",
    roles: [STOREKEEPER, ...ADMINS],
    page: lazy(() => import("@/pages/dashboard/InventoryPage")),
    nav: [{ roles: [STOREKEEPER, ...ADMINS], icon: Package, group: "operations" }],
  },
  {
    path: "supplies",
    title: "Supplies",
    roles: STAFF_ALL,
    page: lazy(() => import("@/pages/dashboard/SuppliesPage")),
    nav: [{ roles: STAFF_ALL, icon: Package, group: "people" }],
  },
  {
    path: "boarding",
    title: "Boarding",
    roles: [...LEADERS, ...TEACHING, PARENT],
    page: lazy(() => import("@/pages/dashboard/BoardingPage")),
    nav: [
      { roles: [...LEADERS, ...TEACHING], icon: BedDouble, group: "operations" },
      { roles: [PARENT], icon: BedDouble, group: "community" },
    ],
  },
  {
    path: "clinic",
    title: "Sick bay",
    roles: [NURSE, ...ADMINS],
    page: lazy(() => import("@/pages/dashboard/ClinicPage")),
    nav: [{ roles: [NURSE, ...ADMINS], icon: HeartPulse, group: "operations" }],
  },
  {
    path: "health",
    title: "Health",
    roles: [PARENT],
    page: lazy(() => import("@/pages/dashboard/HealthPage")),
    nav: [{ roles: [PARENT], icon: HeartPulse, group: "community" }],
  },
  {
    path: "transport",
    title: "Transport",
    roles: [TRANSPORT_MANAGER, ...ADMINS, PARENT, STUDENT],
    page: lazy(() => import("@/pages/dashboard/TransportPage")),
    nav: [
      { roles: [TRANSPORT_MANAGER, ...ADMINS], icon: Bus, group: "operations" },
      { roles: [PARENT, STUDENT], icon: Bus, group: "community", label: "School bus" },
    ],
  },
  {
    path: "reports",
    title: "Reports",
    roles: [...LEADERS, ACCOUNTANT, ADMISSIONS_OFFICER, HR_MANAGER],
    page: lazy(() => import("@/pages/dashboard/ReportsPage")),
    nav: [{ roles: [...LEADERS, ACCOUNTANT, ADMISSIONS_OFFICER, HR_MANAGER], icon: BarChart3, group: "administration" }],
  },
  {
    path: "import",
    title: "Import",
    roles: [...ADMINS, ADMISSIONS_OFFICER, HR_MANAGER],
    page: lazy(() => import("@/pages/dashboard/ImportPage")),
    nav: [{ roles: [...ADMINS, ADMISSIONS_OFFICER, HR_MANAGER], icon: FileUp, group: "people" }],
  },
  {
    path: "website",
    title: "Website",
    roles: [...LEADERS, ADMISSIONS_OFFICER],
    page: lazy(() => import("@/pages/dashboard/WebsitePage")),
    nav: [{ roles: [...LEADERS, ADMISSIONS_OFFICER], icon: Globe, group: "administration" }],
  },
  {
    path: "insights",
    title: "Insights",
    roles: [...LEADERS, ACCOUNTANT],
    page: lazy(() => import("@/pages/dashboard/InsightsPage")),
    nav: [{ roles: [...LEADERS, ACCOUNTANT], icon: Gauge, group: "overview" }],
  },
  {
    path: "security",
    title: "Security",
    roles: ALL_ROLES,
    page: lazy(() => import("@/pages/dashboard/SecurityPage")),
    nav: [{ roles: ALL_ROLES, icon: KeyRound, group: "community" }],
  },
  {
    path: "privacy",
    title: "My data",
    roles: ALL_ROLES,
    page: lazy(() => import("@/pages/dashboard/PrivacyPage")),
    nav: [
      { roles: ADMINS, icon: ShieldCheck, group: "administration", label: "Data requests" },
      { roles: ALL_ROLES.filter((r) => r !== SUPER_ADMIN && r !== ADMIN), icon: ShieldCheck, group: "community" },
    ],
  },
  {
    path: "audit",
    title: "Audit trail",
    roles: [SUPER_ADMIN, ADMIN, PRINCIPAL],
    page: lazy(() => import("@/pages/dashboard/AuditPage")),
    nav: [{ roles: [SUPER_ADMIN, ADMIN, PRINCIPAL], icon: ShieldCheck, group: "administration" }],
  },
  {
    path: "settings",
    title: "Settings",
    roles: ADMINS,
    page: lazy(() => import("@/pages/dashboard/SettingsPage")),
    nav: [{ roles: ADMINS, icon: Settings, group: "administration" }],
  },
];

// ── Derived helpers ──────────────────────────────────────────────────────────

export const toPath = (route: AppRoute) => (route.path ? `/dashboard/${route.path}` : "/dashboard");

export interface NavItem {
  label: string;
  to: string;
  Icon: LucideIcon;
}
export interface NavSection {
  id: NavGroup;
  label: string;
  items: NavItem[];
}

export function getNavForRole(role: Role | undefined): NavSection[] {
  if (!role) return [];
  const sections = new Map<NavGroup, NavItem[]>();
  for (const route of APP_ROUTES) {
    const placement = route.nav?.find((n) => n.roles.includes(role));
    if (!placement) continue;
    const items = sections.get(placement.group) ?? [];
    items.push({ label: placement.label ?? route.title, to: toPath(route), Icon: placement.icon });
    sections.set(placement.group, items);
  }
  return NAV_GROUPS.filter((g) => sections.has(g.id)).map((g) => ({
    id: g.id,
    label: g.label,
    items: sections.get(g.id)!,
  }));
}

/** Title for the current URL (for breadcrumbs and document.title). Handles `:param` routes. */
export function titleForPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  const exact = APP_ROUTES.find((r) => toPath(r) === clean);
  if (exact) return exact.title;
  const pattern = APP_ROUTES.find((r) => r.path.includes(":") && new RegExp(`^${toPath(r).replace(/:[^/]+/g, "[^/]+")}$`).test(clean));
  return pattern?.title ?? "Dashboard";
}
