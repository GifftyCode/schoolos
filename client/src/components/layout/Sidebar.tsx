import { GraduationCap, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";
import { brand } from "@/lib/brand";
import { useAuth } from "@/context/AuthContext";
import { Avatar } from "@/components/ui/Avatar";
import { Tooltip } from "@/components/ui/Tooltip";
import { ROLE_LABELS } from "@/utils/roles";
import { SidebarNav } from "./SidebarNav";

export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link to="/dashboard" className="flex items-center gap-3 rounded-control px-3 py-5" aria-label={collapsed ? `${brand.fullName} home` : undefined}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-gradient-to-br from-champagne-400 to-champagne-600 text-navy-950 shadow-soft">
        <GraduationCap className="h-5 w-5" aria-hidden="true" />
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate font-display text-lg leading-tight text-ivory-50">{brand.name}</span>
          <span className="block truncate text-[0.6875rem] uppercase tracking-[0.18em] text-navy-300">International</span>
        </span>
      )}
    </Link>
  );
}

export function SidebarUser({ collapsed = false }: { collapsed?: boolean }) {
  const { user } = useAuth();
  if (!user) return null;
  const name = `${user.firstName} ${user.lastName}`;
  return (
    <div className={cn("flex items-center gap-3 border-t border-white/10 p-4", collapsed && "justify-center px-2")}>
      <Avatar name={name} size="sm" />
      {!collapsed && (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ivory-50">{name}</p>
          <p className="truncate text-xs text-navy-300">{ROLE_LABELS[user.role]}</p>
        </div>
      )}
    </div>
  );
}

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

/** Desktop rail. On small screens the same content lives in the mobile drawer. */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { user } = useAuth();
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-white/5 bg-navy-950 text-ivory-50 lg:flex",
        "transition-[width] duration-300 ease-premium",
        collapsed ? "w-[4.75rem]" : "w-72"
      )}
    >
      <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between pr-3")}>
        <Brand collapsed={collapsed} />
        {!collapsed && (
          <Tooltip content="Collapse sidebar" side="right">
            <button
              type="button"
              onClick={onToggle}
              aria-label="Collapse sidebar"
              className="rounded-control p-2 text-navy-300 transition-colors hover:bg-white/5 hover:text-ivory-50"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          </Tooltip>
        )}
      </div>
      {collapsed && (
        <Tooltip content="Expand sidebar" side="right">
          <button
            type="button"
            onClick={onToggle}
            aria-label="Expand sidebar"
            className="mx-auto mb-3 rounded-control p-2 text-navy-300 transition-colors hover:bg-white/5 hover:text-ivory-50"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </Tooltip>
      )}
      <SidebarNav role={user?.role} collapsed={collapsed} />
      <SidebarUser collapsed={collapsed} />
    </aside>
  );
}
