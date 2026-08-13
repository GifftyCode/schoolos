import { NavLink } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { getNavForRole } from "../../utils/navConfig";

export function Sidebar({ role, open, onClose }) {
  const nav = getNavForRole(role);

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-950 text-ivory-50
          transition-transform lg:static lg:translate-x-0
          ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center gap-2 px-6 py-6">
          <GraduationCap className="h-6 w-6 text-champagne-400" />
          <span className="font-display text-base tracking-wide">Ivory Hall</span>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {nav.map(({ label, to, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/dashboard"}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${
                  isActive
                    ? "bg-navy-900 text-champagne-400"
                    : "text-navy-100 hover:bg-navy-900/60"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
