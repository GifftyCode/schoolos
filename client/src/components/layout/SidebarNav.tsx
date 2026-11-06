import { NavLink } from "react-router-dom";
import { cn } from "@/lib/cn";
import { getNavForRole } from "@/app/routes";
import { Tooltip } from "@/components/ui/Tooltip";
import { useT } from "@/lib/i18n";
import type { Role } from "@/utils/roles";

interface SidebarNavProps {
  role: Role | undefined;
  collapsed?: boolean;
  onNavigate?: () => void;
}

/** The grouped navigation list, shared by the desktop rail and the mobile drawer. */
export function SidebarNav({ role, collapsed = false, onNavigate }: SidebarNavProps) {
  const t = useT();
  const sections = getNavForRole(role);

  return (
    <nav aria-label={t("Main")} className="flex-1 overflow-y-auto px-3 pb-4">
      {sections.map((section, i) => (
        <div key={section.id} className={cn(i > 0 && "mt-5")}>
          {collapsed ? (
            i > 0 && <div className="mx-3 mb-3 h-px bg-white/10" role="presentation" />
          ) : (
            <p className="mb-1.5 px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-navy-300/80">
              {t(section.label)}
            </p>
          )}
          <ul className="space-y-0.5">
            {section.items.map(({ label: english, to, Icon }) => {
              const label = t(english);
              const link = (
                <NavLink
                  to={to}
                  end={to === "/dashboard"}
                  onClick={onNavigate}
                  aria-label={collapsed ? label : undefined}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium",
                      "transition-colors duration-200",
                      collapsed && "justify-center px-0",
                      isActive
                        ? "bg-white/[0.07] text-ivory-50"
                        : "text-navy-100/80 hover:bg-white/[0.04] hover:text-ivory-50"
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-champagne-400"
                        />
                      )}
                      <Icon
                        className={cn("h-[1.125rem] w-[1.125rem] shrink-0", isActive ? "text-champagne-400" : "text-navy-300")}
                        aria-hidden="true"
                      />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </>
                  )}
                </NavLink>
              );
              return (
                <li key={to}>
                  {collapsed ? (
                    <Tooltip content={label} side="right">
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
